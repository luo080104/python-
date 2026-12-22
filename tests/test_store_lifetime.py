"""A transaction must release its database before a rebuild can replace it."""

import sqlite3

import pytest

from scut_insight.storage import CorpusStore


def test_store_closes_committed_and_rolled_back_connections(tmp_path):
    db = tmp_path / "classroom.db"
    store = CorpusStore(db)
    insert = "INSERT INTO ingest_logs(created_at, source, submitted, searchable, failed_count) VALUES ('', ?, 1, 1, 0)"

    with store._connect() as committed:
        committed.execute(insert, ("kept",))
    with pytest.raises(sqlite3.ProgrammingError):
        committed.execute("SELECT 1")

    with pytest.raises(ValueError, match="abort import"):
        with store._connect() as aborted:
            aborted.execute(insert, ("discarded",))
            raise ValueError("abort import")
    with pytest.raises(sqlite3.ProgrammingError):
        aborted.execute("SELECT 1")

    assert [row["source"] for row in store.get_recent_ingest_logs()] == ["kept"]
    db.rename(tmp_path / "checked.db")


@pytest.mark.parametrize("bad_sample", [False, True])
def test_archive_closes_destination_even_if_sample_is_missing(tmp_path, monkeypatch, bad_sample):
    from pathlib import Path
    from types import SimpleNamespace

    from web import archive

    feed = Path(__file__).resolve().parents[1] / "snapshots" / "117"
    target = tmp_path / "extended.db"
    opened = []

    def capture(destination):
        # Retain a strong reference, so relying on garbage collection cannot pass.
        conn = sqlite3.connect(destination)
        opened.append(conn)
        return conn

    monkeypatch.setattr(archive, "sqlite3", SimpleNamespace(connect=capture))
    if bad_sample:
        real_load = archive.load

        def no_html(path):
            if path.name == "archive.json":
                return real_load(path)[:1]
            return {"raw_html_excerpt": ""}

        monkeypatch.setattr(archive, "load", no_html)
        with pytest.raises(ValueError, match="No HTML excerpt"):
            archive.restore(feed, target)
    else:
        assert len(archive.restore(feed, target).list_articles()) == 117
    assert len(opened) == 1
    with pytest.raises(sqlite3.ProgrammingError):
        opened[0].execute("SELECT 1")
    target.rename(tmp_path / "archive-checked.db")
