"""Check a saved evidence file against a local SCUT database with Python alone."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB = ROOT / "data/processed/scut_insight.db"


def verify(data: dict, database: Path = DEFAULT_DB) -> int:
    """Validate references against a single consistent, read-only SQLite snapshot."""
    if not isinstance(data, dict) or data.get("format") != "scut-evidence-v1":
        raise ValueError("Unknown evidence file format")
    quotes = data.get("quotes")
    if not isinstance(quotes, list) or not quotes:
        raise ValueError("Expected at least one quotation")
    seen = set()
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        manifest = db.execute(
            "SELECT corpus_version, corpus_sha256 FROM corpus_manifests WHERE is_active=1"
        ).fetchone()
        if not manifest or not manifest["corpus_sha256"] or any(
            data.get(k) != manifest[k] for k in manifest.keys()
        ):
            raise ValueError("Corpus mismatch. Select the database used to export this file.")
        for i, q in enumerate(quotes, 1):
            if not isinstance(q, dict) or not isinstance(q.get("passage_id"), str):
                raise ValueError(f"Entry {i} has no passage ID")
            row = db.execute(
                """SELECT a.article_id, title, publication_date, source_url, content_hash, p.text
                   FROM articles a JOIN passages p USING(article_id)
                   WHERE p.passage_id=? AND p.body_version=a.body_version""",
                (q["passage_id"],),
            ).fetchone()
            if not row or any(k not in q or row[k] != q[k] for k in row.keys() if k != "text"):
                raise ValueError(f"Entry {i} does not match the article or its source")
            start, end = q.get("start"), q.get("end")
            if (
                type(start) is not int or type(end) is not int
                or not 0 <= start < end <= len(row["text"])
                or row["text"][start:end] != q.get("text")
            ):
                raise ValueError(f"Entry {i} has an invalid range or altered text")
            key = q["passage_id"], start, end
            if key in seen:
                raise ValueError(f"Entry {i} is a duplicate")
            seen.add(key)
    return len(seen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    opts = parser.parse_args()
    try:
        count = verify(json.loads(opts.file.read_text(encoding="utf-8")), opts.db)
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.exit(1, f"Verification failed. {exc}\n")
    print(f"Verified {count} source spans. Relevance still requires human review.")
