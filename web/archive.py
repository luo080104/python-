"""Incremental live news feed. Never open the classroom database for writing."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
import time
from contextlib import closing
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup
from fastapi.testclient import TestClient

from scut_insight.app import create_app
from scut_insight.cleaner import normalize_for_search, parse_article_html
from scut_insight.collector import (
    create_session,
    list_page_url,
    parse_list_page,
    url_to_slug,
)
from scut_insight.config import PROJECT_ROOT, USER_AGENT
from scut_insight.models import Article, Passage
from scut_insight.storage import CorpusStore, compute_corpus_sha256
from web.build import add_index, public_sample

OFFICIAL = re.compile(r"https://www\.scut\.edu\.cn/en/\d{4}/\d{4}/(c\d+a\d+)/page\.htm")
FROZEN = PROJECT_ROOT / "data/processed/scut_insight.db"
BASE_HASH = "9c5ca3460d7c4b51fbe203d63d024189d9b7412d3741d857903ac1c855f6b6e9"


def save(path, value):
    encoded = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(encoded)
    tmp.replace(path)
    return hashlib.sha256(encoded).hexdigest()


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


class Fetcher:
    def __init__(self, cache=None):
        self.cache = cache
        self.client = create_session()
        self.robots = RobotFileParser()
        self.delay = 1.6
        robots = self.get("https://www.scut.edu.cn/robots.txt", "robots.txt")
        # The official file currently contains bare Disallow rules.
        if not robots:
            raise RuntimeError("No robots policy received")
        lines = robots.splitlines()
        if not re.search(r"(?im)^\s*user-agent:", robots):
            lines.insert(0, "User-agent: *")
        self.robots.parse(lines)
        self.delay = max(self.delay, self.robots.crawl_delay(USER_AGENT) or 0)

    def get(self, url, name):
        if name != "robots.txt" and not self.robots.can_fetch(USER_AGENT, url):
            raise RuntimeError("Not allowed by robots.txt")
        if self.cache:
            p = self.cache / name
            return p.read_text(encoding="utf8") if p.is_file() else None
        time.sleep(self.delay)
        response = self.client.get(url, timeout=25, allow_redirects=False)
        if response.status_code == 404:
            return None
        if response.status_code != 200:
            raise RuntimeError(f"HTTP {response.status_code} at {url}")
        text = response.content.decode("utf8")
        if re.search(
            r"<title>[^<]*(?:captcha|access denied|人机验证|安全验证)", text, re.I
        ):
            raise RuntimeError("Site challenge, stopping")
        return text


def list_news(fetcher):
    page = last = 1
    seen = {}
    missing = []
    while page <= last:
        url = list_page_url(page)
        html = fetcher.get(url, f"{page}.html")
        if not html:
            if page == 1:
                raise RuntimeError("Missing news homepage")
            missing.append(page)
        else:
            entries = parse_list_page(html, url, page)
            if not entries:
                raise ValueError(f"Unrecognized list format at {url}")
            for item in entries:
                if OFFICIAL.fullmatch(item.url):
                    seen.setdefault(url_to_slug(item.url), item)
            links = BeautifulSoup(html, "lxml").select("ul.pages a[href]")
            for link in links:
                hit = re.search(r"/Newsw/list(\d+)\.htm$", link["href"])
                if hit:
                    last = max(last, int(hit[1]))
            if last > 500:
                raise ValueError("Unexpected pagination")
        page += 1
    print(
        "Listed",
        len(seen),
        "items in",
        last,
        "pages. Unavailable pages",
        missing,
        flush=True,
    )
    return seen, missing


def decode(row):
    fields = dict(row)
    fields["passages"] = [
        Passage(**p, normalized_text=normalize_for_search(p["text"]))
        for p in fields["passages"]
    ]
    a = Article(**fields)
    match = OFFICIAL.fullmatch(a.source_url or "")
    text = "\n\n".join(p.text for p in a.passages)
    if (
        not match
        or match[1] != a.article_id
        or not a.publication_date
        or not text
        or hashlib.sha256(text.encode()).hexdigest()[:16] != a.content_hash
    ):
        raise ValueError(f"Invalid source {a.article_id}")
    return a


def encode(article):
    row = article.to_full_dict()
    row["passages"] = [p.to_api_dict() for p in article.passages]
    return row


def restore(feed, dest):
    if dest.exists():
        raise FileExistsError(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(FROZEN, dest)
    store = CorpusStore(dest)
    if compute_corpus_sha256(store.list_articles()) != BASE_HASH:
        raise ValueError("Original classroom database required")
    extras = feed / "archive.json"
    if extras.exists():
        for row in load(extras):
            article = decode(row)
            if store.upsert_article(article)[1] != "inserted":
                raise ValueError("Repeated article ID")
        with closing(sqlite3.connect(dest)) as db, db:
            db.execute(
                "CREATE TABLE source_samples(article_id TEXT PRIMARY KEY, content_hash TEXT, sample TEXT)"
            )
            for row in load(extras):
                sample = load(feed / (row["article_id"] + ".json"))
                if not sample["raw_html_excerpt"]:
                    raise ValueError("No HTML excerpt")
                db.execute(
                    "INSERT INTO source_samples VALUES(?,?,?)",
                    (
                        row["article_id"],
                        row["content_hash"],
                        json.dumps(sample, ensure_ascii=False),
                    ),
                )
        header = load(feed / "latest.json")
        if compute_corpus_sha256(store.list_articles()) != header["digest"]:
            raise ValueError("Invalid feed hash")
        store.record_manifest("live-" + header["digest"][:16])
    return store


def duplicate(a, others):
    def words(row):
        return " ".join(p.text for p in row.passages).casefold().split()

    for other in others:
        if a.content_hash == other.content_hash:
            return other.article_id
        if (
            a.title.strip().casefold() == other.title.strip().casefold()
            and SequenceMatcher(None, words(a), words(other), autojunk=False).ratio()
            >= 0.95
        ):
            return other.article_id
    return None


def update(feed, cache=None, report=None):
    feed.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "online.db"
        store = restore(feed, path)
        previous = store.list_articles()
        ids = {a.article_id for a in previous}
        duplicates = {}
        fetcher = Fetcher(cache)
        items, missing = list_news(fetcher)
        new = []
        rejected = []
        for aid, item in items.items():
            if aid in ids:
                continue
            html = fetcher.get(item.url, aid + ".html")
            if not html or "wp_articlecontent" not in html:
                rejected.append(aid)
                continue
            try:
                article = parse_article_html(
                    html,
                    source_url=item.url,
                    list_title=item.title,
                    list_date_raw=item.publication_date_raw,
                    list_brief=item.list_brief,
                    fetched_at=datetime.now(timezone.utc).isoformat(),
                )
                decode(encode(article))
            except ValueError:
                rejected.append(aid)
                continue
            match = duplicate(article, previous + new)
            if match:
                duplicates[aid] = match
                continue
            store.upsert_article(article, raw_html=html)
            new.append(article)
        print("Added", len(new), "unavailable or duplicate", rejected, flush=True)
        if report is not None:
            report.update(listed=len(items), missing_pages=missing,
                          added=[a.article_id for a in new], rejected=rejected,
                          duplicates=duplicates, retained_unlisted=sorted(ids - items.keys()))
        if not new and (feed / "latest.json").exists():
            return False
        articles = store.list_articles()
        digest = compute_corpus_sha256(articles)
        store.record_manifest("live-" + digest[:16])
        with TestClient(create_app(db_path=path, read_only=True)) as client:
            payload = client.get("/api/corpus").raise_for_status().json()
            add_index(payload)
            raw = {}
            for a in new:
                raw[a.article_id] = public_sample(client, a.article_id)
        extras = load(feed / "archive.json") if (feed / "archive.json").exists() else []
        save(feed / "archive.json", extras + [encode(a) for a in new])
        for aid, sample in raw.items():
            save(feed / (aid + ".json"), sample)
        sha = save(feed / "corpus.json", payload)
        save(
            feed / "latest.json",
            dict(
                digest=digest,
                sha256=sha,
                count=len(articles),
                latest=articles[0].publication_date,
                oldest=articles[-1].publication_date,
                listed=len(items),
                missing_pages=missing,
                rejected=rejected,
                duplicates=duplicates,
            ),
        )
        return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("feed", type=Path)
    parser.add_argument(
        "--offline", type=Path, help="Replay saved numbered lists and original pages"
    )
    parser.add_argument(
        "--restore", type=Path, help="Produce a fresh database instead of downloading"
    )
    opts = parser.parse_args()
    if opts.restore:
        restore(opts.feed, opts.restore)
    else:
        update(opts.feed, opts.offline)
