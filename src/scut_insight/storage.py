"""SQLite storage layer with transactional upsert, version-safe passage IDs, and raw snapshots."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import DEFAULT_DB_PATH
from .models import Article, Passage

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS articles (
    article_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    publication_date TEXT,
    publication_date_raw TEXT,
    date_source TEXT NOT NULL DEFAULT 'missing',
    source_url TEXT,
    canonical_url TEXT UNIQUE,
    topic TEXT NOT NULL,
    topic_source TEXT NOT NULL DEFAULT 'rule',
    brief TEXT NOT NULL DEFAULT '',
    keywords_json TEXT NOT NULL DEFAULT '[]',
    keyword_source TEXT NOT NULL DEFAULT 'rule',
    body_version INTEGER NOT NULL DEFAULT 1,
    content_hash TEXT NOT NULL,
    parser_version TEXT NOT NULL,
    fetched_at TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'indexed',
    raw_html_path TEXT
);

CREATE TABLE IF NOT EXISTS passages (
    passage_id TEXT PRIMARY KEY,
    article_id TEXT NOT NULL,
    body_version INTEGER NOT NULL,
    ordinal INTEGER NOT NULL,
    text TEXT NOT NULL,
    normalized_text TEXT NOT NULL,
    FOREIGN KEY (article_id) REFERENCES articles(article_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_passages_article ON passages(article_id, ordinal);

CREATE TABLE IF NOT EXISTS raw_snapshots (
    article_id TEXT PRIMARY KEY,
    raw_html TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    FOREIGN KEY (article_id) REFERENCES articles(article_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS corpus_manifests (
    corpus_version TEXT PRIMARY KEY,
    is_active INTEGER NOT NULL DEFAULT 1,
    built_at TEXT NOT NULL,
    article_count INTEGER NOT NULL,
    passage_count INTEGER NOT NULL,
    date_min TEXT,
    date_max TEXT,
    missing_date_count INTEGER NOT NULL DEFAULT 0,
    missing_url_count INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS ingest_logs (
    log_id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    source TEXT NOT NULL,
    submitted INTEGER NOT NULL,
    searchable INTEGER NOT NULL,
    failed_count INTEGER NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}'
);
"""


class CorpusStore:
    """SQLite-backed store for SCUT Insight corpus and raw HTML snapshots."""

    def __init__(self, db_path: Path | str = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)

    def upsert_article(
        self,
        article: Article,
        raw_html: str | None = None,
        *,
        reject_duplicate: bool = False,
    ) -> tuple[Article, str]:
        """Idempotently insert or update an article.

        Returns `(saved_article, action)` where action is `'inserted'`, `'unchanged'`, or `'updated'`.
        If the article body changes, increments `body_version` so old passage IDs are never reused
        for modified text.
        """
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            existing = None
            if article.canonical_url:
                existing = conn.execute(
                    "SELECT article_id, content_hash, body_version FROM articles WHERE canonical_url = ? OR article_id = ?",
                    (article.canonical_url, article.article_id),
                ).fetchone()
            else:
                existing = conn.execute(
                    "SELECT article_id, content_hash, body_version FROM articles WHERE article_id = ?",
                    (article.article_id,),
                ).fetchone()

            if existing is not None:
                if reject_duplicate and existing["content_hash"] == article.content_hash:
                    raise ValueError(
                        f"与已收录文章重复（article_id: {existing['article_id']}）"
                    )
                if existing["content_hash"] == article.content_hash:
                    # Update metadata only, keep existing body_version & passage_ids
                    article.article_id = existing["article_id"]
                    article.body_version = existing["body_version"]
                    conn.execute(
                        """
                        UPDATE articles
                        SET title = ?, publication_date = COALESCE(?, publication_date),
                            publication_date_raw = COALESCE(?, publication_date_raw),
                            date_source = CASE WHEN ? IS NOT NULL THEN ? ELSE date_source END,
                            source_url = COALESCE(?, source_url),
                            topic = ?, topic_source = ?, brief = ?,
                            keywords_json = ?, keyword_source = ?, parser_version = ?,
                            raw_html_path = COALESCE(?, raw_html_path)
                        WHERE article_id = ?
                        """,
                        (
                            article.title,
                            article.publication_date,
                            article.publication_date_raw,
                            article.publication_date,
                            article.date_source,
                            article.source_url,
                            article.topic,
                            article.topic_source,
                            article.brief,
                            json.dumps(article.keywords, ensure_ascii=False),
                            article.keyword_source,
                            article.parser_version,
                            article.raw_html_path,
                            article.article_id,
                        ),
                    )
                    if raw_html is not None:
                        conn.execute(
                            "INSERT OR REPLACE INTO raw_snapshots (article_id, raw_html, saved_at) VALUES (?, ?, ?)",
                            (article.article_id, raw_html, now),
                        )
                    return article, "unchanged"

                # Body changed -> bump body_version and regenerate passage IDs
                article.article_id = existing["article_id"]
                article.body_version = int(existing["body_version"]) + 1
                for p in article.passages:
                    p.passage_id = f"{article.article_id}-v{article.body_version}-p{p.ordinal}"
                action = "updated"
            else:
                action = "inserted"

            conn.execute(
                """
                INSERT OR REPLACE INTO articles (
                    article_id, title, publication_date, publication_date_raw, date_source,
                    source_url, canonical_url, topic, topic_source, brief,
                    keywords_json, keyword_source, body_version, content_hash,
                    parser_version, fetched_at, status, raw_html_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    article.article_id,
                    article.title,
                    article.publication_date,
                    article.publication_date_raw,
                    article.date_source,
                    article.source_url,
                    article.canonical_url,
                    article.topic,
                    article.topic_source,
                    article.brief,
                    json.dumps(article.keywords, ensure_ascii=False),
                    article.keyword_source,
                    article.body_version,
                    article.content_hash,
                    article.parser_version,
                    article.fetched_at or now,
                    article.status,
                    article.raw_html_path,
                ),
            )
            conn.execute("DELETE FROM passages WHERE article_id = ?", (article.article_id,))
            conn.executemany(
                """
                INSERT INTO passages (passage_id, article_id, body_version, ordinal, text, normalized_text)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        p.passage_id,
                        article.article_id,
                        article.body_version,
                        p.ordinal,
                        p.text,
                        p.normalized_text,
                    )
                    for p in article.passages
                ],
            )
            if raw_html is not None:
                conn.execute(
                    "INSERT OR REPLACE INTO raw_snapshots (article_id, raw_html, saved_at) VALUES (?, ?, ?)",
                    (article.article_id, raw_html, now),
                )
        return article, action

    def list_articles(self) -> list[Article]:
        with self._connect() as conn:
            art_rows = conn.execute(
                """
                SELECT * FROM articles
                WHERE status = 'indexed'
                ORDER BY COALESCE(publication_date, '0000-00-00') DESC, article_id ASC
                """
            ).fetchall()
            pass_rows = conn.execute(
                "SELECT * FROM passages ORDER BY article_id ASC, ordinal ASC"
            ).fetchall()

        by_art: dict[str, list[Passage]] = {}
        for pr in pass_rows:
            by_art.setdefault(pr["article_id"], []).append(
                Passage(
                    passage_id=pr["passage_id"],
                    ordinal=pr["ordinal"],
                    text=pr["text"],
                    normalized_text=pr["normalized_text"],
                )
            )

        articles: list[Article] = []
        for row in art_rows:
            articles.append(
                Article(
                    article_id=row["article_id"],
                    title=row["title"],
                    publication_date=row["publication_date"],
                    publication_date_raw=row["publication_date_raw"],
                    date_source=row["date_source"],
                    source_url=row["source_url"],
                    canonical_url=row["canonical_url"],
                    topic=row["topic"],
                    topic_source=row["topic_source"],
                    brief=row["brief"],
                    keywords=json.loads(row["keywords_json"] or "[]"),
                    keyword_source=row["keyword_source"],
                    passages=by_art.get(row["article_id"], []),
                    body_version=row["body_version"],
                    content_hash=row["content_hash"],
                    parser_version=row["parser_version"],
                    fetched_at=row["fetched_at"],
                    status=row["status"],
                    raw_html_path=row["raw_html_path"],
                )
            )
        return articles

    def get_article(self, article_id: str) -> Article | None:
        for art in self.list_articles():
            if art.article_id == article_id:
                return art
        return None

    def get_raw_snapshot(self, article_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT raw_html, saved_at FROM raw_snapshots WHERE article_id = ?",
                (article_id,),
            ).fetchone()
        if not row:
            return None
        return {"raw_html": row["raw_html"], "saved_at": row["saved_at"]}

    def record_manifest(self, corpus_version: str, notes: str = "") -> dict[str, Any]:
        arts = self.list_articles()
        dates = sorted(a.publication_date for a in arts if a.publication_date)
        now = datetime.now(timezone.utc).isoformat()
        manifest = {
            "corpus_version": corpus_version,
            "built_at": now,
            "article_count": len(arts),
            "passage_count": sum(len(a.passages) for a in arts),
            "date_min": dates[0] if dates else None,
            "date_max": dates[-1] if dates else None,
            "missing_date_count": sum(1 for a in arts if not a.publication_date),
            "missing_url_count": sum(1 for a in arts if not a.source_url),
            "notes": notes,
        }
        with self._connect() as conn:
            conn.execute("UPDATE corpus_manifests SET is_active = 0")
            conn.execute(
                """
                INSERT OR REPLACE INTO corpus_manifests (
                    corpus_version, is_active, built_at, article_count, passage_count,
                    date_min, date_max, missing_date_count, missing_url_count, notes
                ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    manifest["corpus_version"],
                    manifest["built_at"],
                    manifest["article_count"],
                    manifest["passage_count"],
                    manifest["date_min"],
                    manifest["date_max"],
                    manifest["missing_date_count"],
                    manifest["missing_url_count"],
                    manifest["notes"],
                ),
            )
        return manifest

    def get_active_manifest(self) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM corpus_manifests WHERE is_active = 1 ORDER BY built_at DESC LIMIT 1"
            ).fetchone()
        if row:
            return dict(row)
        arts = self.list_articles()
        dates = sorted(a.publication_date for a in arts if a.publication_date)
        return {
            "corpus_version": "unversioned",
            "built_at": "",
            "article_count": len(arts),
            "passage_count": sum(len(a.passages) for a in arts),
            "date_min": dates[0] if dates else None,
            "date_max": dates[-1] if dates else None,
            "missing_date_count": sum(1 for a in arts if not a.publication_date),
            "missing_url_count": sum(1 for a in arts if not a.source_url),
            "notes": "",
        }

    def log_ingest(
        self,
        *,
        source: str,
        submitted: int,
        searchable: int,
        failed: list[dict[str, str]],
    ) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO ingest_logs (created_at, source, submitted, searchable, failed_count, details_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    now,
                    source,
                    submitted,
                    searchable,
                    len(failed),
                    json.dumps({"failed": failed}, ensure_ascii=False),
                ),
            )

    def get_recent_ingest_logs(self, limit: int = 10) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM ingest_logs ORDER BY log_id DESC LIMIT ?", (limit,)
            ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["details"] = json.loads(d.pop("details_json") or "{}")
            out.append(d)
        return out

    def export_corpus_payload(self) -> dict[str, Any]:
        manifest = self.get_active_manifest()
        articles = self.list_articles()
        return {
            "corpus_version": manifest["corpus_version"],
            "demo": False,
            "note": "Real SCUT English News corpus (https://www.scut.edu.cn/en/Newsw/list.htm)",
            "articles": [a.to_api_dict() for a in articles],
        }
