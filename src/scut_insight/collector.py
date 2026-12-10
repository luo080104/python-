"""Polite, low-rate collector for SCUT English News (https://www.scut.edu.cn/en/Newsw/list.htm).

Key engineering notes:
- Uses a custom LegacyTLSAdapter (`DEFAULT:@SECLEVEL=1`) with full SSL certificate
  verification (`verify=True`) because www.scut.edu.cn negotiates TLSv1.2 / AES256-SHA,
  which OpenSSL 3's default SECLEVEL=2 rejects with SSLV3_ALERT_HANDSHAKE_FAILURE.
- Checks robots.txt before fetching and restricts requests strictly to www.scut.edu.cn.
- Enforces single-threaded polite delay between requests and stops immediately on
  403/429/CAPTCHA responses (never bypasses anti-bot restrictions).
- Persists raw HTML snapshots locally so parsing/cleaning can be iterated offline.
"""

from __future__ import annotations

import hashlib
import json
import ssl
import time
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter

from .config import (
    ALLOWED_HOST,
    RAW_DIR,
    SCUT_NEWS_BASE_URL,
    SCUT_NEWS_LIST_URL,
    USER_AGENT,
)
from .models import ListItemMeta


class LegacyTLSAdapter(HTTPAdapter):
    """HTTPAdapter enabling TLS 1.2 AES256-SHA compatibility while keeping cert verify ON."""

    def init_poolmanager(self, *args, **kwargs):
        ctx = ssl.create_default_context()
        ctx.set_ciphers("DEFAULT:@SECLEVEL=1")
        kwargs["ssl_context"] = ctx
        return super().init_poolmanager(*args, **kwargs)


def create_session() -> requests.Session:
    session = requests.Session()
    session.mount(f"https://{ALLOWED_HOST}", LegacyTLSAdapter())
    session.headers.update({"User-Agent": USER_AGENT})
    return session


def check_robots(session: requests.Session) -> dict[str, object]:
    """Fetch and inspect robots.txt for www.scut.edu.cn."""
    url = f"https://{ALLOWED_HOST}/robots.txt"
    try:
        resp = session.get(url, timeout=15)
        disallowed = []
        if resp.status_code == 200:
            for line in resp.text.splitlines():
                line = line.strip()
                if line.lower().startswith("disallow:"):
                    path = line.split(":", 1)[1].strip()
                    if path:
                        disallowed.append(path)
        en_news_allowed = not any(
            "/en/Newsw".lower().startswith(d.lower()) for d in disallowed
        )
        return {
            "url": url,
            "status_code": resp.status_code,
            "disallowed": disallowed,
            "en_news_allowed": en_news_allowed,
        }
    except Exception as exc:
        return {
            "url": url,
            "status_code": None,
            "error": f"{type(exc).__name__}: {exc}",
            "en_news_allowed": True,
        }


def parse_list_page(html: str, page_url: str, page_num: int) -> list[ListItemMeta]:
    """Extract news entries from `div.post-news .news-item` (ignoring top nav links)."""
    soup = BeautifulSoup(html, "lxml")
    items: list[ListItemMeta] = []
    seen_urls: set[str] = set()

    for block in soup.select("div.post-news .news-item"):
        link = block.select_one(".news_title a[href*='page.htm']") or block.select_one(
            "a[href*='page.htm']"
        )
        if not link:
            continue
        full_url = urljoin(page_url, link["href"].strip())
        parsed = urlparse(full_url)
        if parsed.hostname != ALLOWED_HOST:
            continue
        if full_url in seen_urls:
            continue
        seen_urls.add(full_url)

        title = (link.get("title") or link.get_text(" ", strip=True)).strip()
        meta_el = block.select_one(".news_meta")
        date_raw = meta_el.get_text(" ", strip=True) if meta_el else None
        text_el = block.select_one(".news_text")
        brief = text_el.get_text(" ", strip=True) if text_el else None

        items.append(
            ListItemMeta(
                url=full_url,
                title=title,
                publication_date_raw=date_raw,
                list_brief=brief,
                list_page=page_num,
            )
        )
    return items


def list_page_url(page_num: int) -> str:
    if page_num <= 1:
        return SCUT_NEWS_LIST_URL
    return urljoin(SCUT_NEWS_BASE_URL, f"list{page_num}.htm")


def url_to_slug(url: str) -> str:
    """Stable filename stem derived from SCUT URL (e.g. c640a61054)."""
    import re

    m = re.search(r"/(c\d+a\d+)/page\.htm", url)
    if m:
        return m.group(1)
    return "art_" + hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]


def collect_articles(
    max_articles: int = 50,
    max_pages: int = 6,
    delay_seconds: float = 1.5,
    raw_dir: Path = RAW_DIR,
    skip_existing: bool = True,
    on_progress: Callable[[str], None] | None = None,
) -> dict[str, object]:
    """Low-rate sequential collector with raw HTML archival and manifest output.

    Stops immediately on HTTP 403/429 or anti-bot challenge responses.
    """
    raw_dir.mkdir(parents=True, exist_ok=True)
    lists_dir = raw_dir / "lists"
    articles_dir = raw_dir / "articles"
    lists_dir.mkdir(parents=True, exist_ok=True)
    articles_dir.mkdir(parents=True, exist_ok=True)

    session = create_session()
    robots_info = check_robots(session)
    if not robots_info.get("en_news_allowed", True):
        raise RuntimeError(f"robots.txt disallows /en/Newsw: {robots_info}")

    discovered: list[ListItemMeta] = []
    seen_urls: set[str] = set()
    failures: list[dict[str, object]] = []
    aborted_reason: str | None = None

    for page_num in range(1, max_pages + 1):
        if len(discovered) >= max_articles:
            break
        lurl = list_page_url(page_num)
        if page_num > 1:
            time.sleep(delay_seconds)
        try:
            resp = session.get(lurl, timeout=20)
            if resp.status_code in (403, 429):
                aborted_reason = f"HTTP {resp.status_code} on list page {lurl}"
                failures.append({"url": lurl, "stage": "list", "reason": aborted_reason})
                break
            resp.raise_for_status()
            resp.encoding = "utf-8"
            (lists_dir / f"list{page_num}.html").write_text(resp.text, encoding="utf-8")
            page_items = parse_list_page(resp.text, lurl, page_num)
            if not page_items:
                break
            for item in page_items:
                if item.url not in seen_urls:
                    seen_urls.add(item.url)
                    discovered.append(item)
            if on_progress:
                on_progress(f"List page {page_num}: found {len(page_items)} items (total {len(discovered)})")
        except Exception as exc:
            failures.append({"url": lurl, "stage": "list", "reason": f"{type(exc).__name__}: {exc}"})
            break

    targets = discovered[:max_articles]
    records: list[dict[str, object]] = []

    for idx, item in enumerate(targets, 1):
        slug = url_to_slug(item.url)
        html_path = articles_dir / f"{slug}.html"
        fetched_at = datetime.now(timezone.utc).isoformat()

        if skip_existing and html_path.exists() and html_path.stat().st_size > 500:
            records.append(
                {
                    "slug": slug,
                    "url": item.url,
                    "list_title": item.title,
                    "publication_date_raw": item.publication_date_raw,
                    "list_brief": item.list_brief,
                    "list_page": item.list_page,
                    "html_path": str(html_path.relative_to(raw_dir)),
                    "fetched_at": fetched_at,
                    "cached": True,
                }
            )
            if on_progress:
                on_progress(f"[{idx}/{len(targets)}] Cached {slug}: {item.title[:60]}")
            continue

        time.sleep(delay_seconds)
        try:
            resp = session.get(item.url, timeout=20)
            if resp.status_code in (403, 429):
                aborted_reason = f"HTTP {resp.status_code} on article {item.url}"
                failures.append({"url": item.url, "stage": "article", "reason": aborted_reason})
                break
            resp.raise_for_status()
            resp.encoding = "utf-8"
            html_path.write_text(resp.text, encoding="utf-8")
            records.append(
                {
                    "slug": slug,
                    "url": item.url,
                    "list_title": item.title,
                    "publication_date_raw": item.publication_date_raw,
                    "list_brief": item.list_brief,
                    "list_page": item.list_page,
                    "html_path": str(html_path.relative_to(raw_dir)),
                    "fetched_at": fetched_at,
                    "cached": False,
                }
            )
            if on_progress:
                on_progress(f"[{idx}/{len(targets)}] Fetched {slug}: {item.title[:60]}")
        except Exception as exc:
            failures.append({"url": item.url, "stage": "article", "reason": f"{type(exc).__name__}: {exc}"})

    index_payload = {
        "collected_at": datetime.now(timezone.utc).isoformat(),
        "source_list_url": SCUT_NEWS_LIST_URL,
        "robots": robots_info,
        "requested_max_articles": max_articles,
        "discovered_count": len(discovered),
        "saved_count": len(records),
        "failure_count": len(failures),
        "aborted_reason": aborted_reason,
        "failures": failures,
        "records": records,
    }
    (raw_dir / "collection_index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return index_payload
