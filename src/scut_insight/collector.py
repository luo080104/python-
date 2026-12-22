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
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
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
from .downloader import ROBOTS_URL, NewsDownloader, StopBatch, is_news_html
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
    if max_articles < 1 or max_pages < 1:
        raise ValueError("max_articles and max_pages must be positive")
    raw_dir.mkdir(parents=True, exist_ok=True)
    discovered: list[ListItemMeta] = []
    seen_urls: set[str] = set()
    records, failures = [], []
    stage, url = "robots", ROBOTS_URL
    robots_info = {"url": url, "en_news_allowed": False}
    index = raw_dir / "collection_index.json"
    prior = {}
    if skip_existing:
        previous = index if index.exists() else raw_dir / "collection_attempt.json"
        if previous.exists():
            prior = {
                r["url"]: r
                for r in json.loads(previous.read_text(encoding="utf-8"))["records"]
            }
    # A failed refresh must not mix new list pages with the previous good index.
    with TemporaryDirectory(dir=raw_dir) as tmp, create_session() as session:
        batch = NewsDownloader(session, delay_seconds)
        pending = Path(tmp)
        (pending / "lists").mkdir()
        (pending / "articles").mkdir()
        try:
            robots_info = batch.read_policy()
            for page_num in range(1, max_pages + 1):
                if len(discovered) >= max_articles:
                    break
                stage, url = "list", list_page_url(page_num)
                data = batch.download(url)
                page_items = parse_list_page(data.decode("utf-8-sig"), url, page_num)
                if not page_items:
                    raise StopBatch("Empty or unrecognized news list")
                (pending / "lists" / f"list{page_num}.html").write_bytes(data)
                for item in page_items:
                    if item.url not in seen_urls:
                        seen_urls.add(item.url)
                        discovered.append(item)
                if on_progress:
                    on_progress(
                        f"List page {page_num}: found {len(page_items)} items (total {len(discovered)})"
                    )

            targets = discovered[:max_articles]
            for idx, item in enumerate(targets, 1):
                stage, url = "article", item.url
                slug = url_to_slug(url)
                relative = f"articles/{slug}.html"
                path = raw_dir / relative
                old = prior.get(url, {})
                data = path.read_bytes() if skip_existing and path.is_file() else b""
                cached = (
                    bool(old)
                    and is_news_html(data, listing=False)
                    and (
                        not old.get("sha256")
                        or hashlib.sha256(data).hexdigest() == old["sha256"]
                    )
                )
                if not cached:
                    data = batch.download(url)
                    (pending / relative).write_bytes(data)
                records.append(
                    {
                        "slug": slug,
                        "url": url,
                        "list_title": item.title,
                        "publication_date_raw": item.publication_date_raw,
                        "list_brief": item.list_brief,
                        "list_page": item.list_page,
                        "html_path": relative,
                        "fetched_at": old.get("fetched_at", "")
                        if cached
                        else datetime.now(timezone.utc).isoformat(),
                        "cached": cached,
                        "sha256": hashlib.sha256(data).hexdigest(),
                    }
                )
                if on_progress:
                    action = "Cached" if cached else "Fetched"
                    on_progress(
                        f"[{idx}/{len(targets)}] {action} {slug}: {item.title[:60]}"
                    )
        except StopBatch as exc:
            failures.append({"url": url, "stage": stage, "reason": str(exc)})
        if not failures and len(records) < max_articles:
            failures.append(
                {
                    "stage": "list",
                    "url": list_page_url(max_pages),
                    "reason": "Insufficient articles within page limit",
                }
            )

        # On the first run, keep successful files for a later manual retry.
        # On a failed refresh, leave ALL files of the existing release intact.
        preserve = bool(failures) and index.exists()
        if not preserve:
            for file in pending.glob("*/*.html"):
                dest = raw_dir / file.relative_to(pending)
                dest.parent.mkdir(exist_ok=True)
                file.replace(dest)
        else:
            records = [r for r in records if r["cached"]]
        result = {
            "collected_at": datetime.now(timezone.utc).isoformat(),
            "source_list_url": SCUT_NEWS_LIST_URL,
            "robots": robots_info,
            "requests": batch.events,
            "requested_max_articles": max_articles,
            "discovered_count": len(discovered),
            "saved_count": len(records),
            "failure_count": len(failures),
            "aborted_reason": failures[0]["reason"] if failures else None,
            "failures": failures,
            "records": records,
        }
        output = raw_dir / "collection_attempt.json" if failures else index
        temp = pending / output.name
        temp.write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        temp.replace(output)
        return result
