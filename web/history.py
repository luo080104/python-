"""Local versioned news snapshots. The active pointer changes only after verification."""

import argparse
import hashlib
import shutil
import tempfile
from pathlib import Path

from web.archive import load, restore, save, update


def verify(feed):
    meta = load(feed / "latest.json")
    payload = load(feed / "corpus.json")
    if (
        hashlib.sha256((feed / "corpus.json").read_bytes()).hexdigest()
        != meta["sha256"]
    ):
        raise ValueError("Snapshot checksum mismatch")
    with tempfile.TemporaryDirectory() as temp:
        rows = restore(feed, Path(temp) / "test.db").list_articles()
    if len(rows) != len(payload["articles"]) or len(rows) != meta["count"]:
        raise ValueError("Unexpected number of records")
    for a, b in zip(rows, payload["articles"]):
        for key in (
            "article_id",
            "title",
            "source_url",
            "publication_date",
            "content_hash",
        ):
            if getattr(a, key) != b[key]:
                raise ValueError(f"Changed {key} in {a.article_id}")
        if [p.text for p in a.passages] != [p["text"] for p in b["passages"]]:
            raise ValueError("Changed passage")
    return meta


def activate(root, digest):
    path = root / digest
    if not digest.isalnum() or len(digest) != 64 or verify(path)["sha256"] != digest:
        raise ValueError("Invalid version")
    save(root / "current.json", {"version": digest})
    return path


def refresh(root, cache=None):
    root.mkdir(parents=True, exist_ok=True)
    pointer = root / "current.json"
    previous = load(pointer)["version"] if pointer.exists() else None
    with tempfile.TemporaryDirectory(dir=root) as folder:
        stage = Path(folder) / "feed"
        if previous:
            shutil.copytree(activate(root, previous), stage)
        report = {"parent": previous}
        changed = update(stage, cache, report)
        meta = verify(stage)
        digest = meta["sha256"]
        dest = root / digest
        if not dest.exists():
            stage.rename(dest)
        activate(root, digest)
        report.update(version=digest, changed=changed, count=meta["count"])
        save(root / "last-run.json", report)
        if changed:
            save(root / (digest + ".json"), report)
        return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("root", type=Path)
    group = cli.add_mutually_exclusive_group()
    group.add_argument("--offline", type=Path)
    group.add_argument("--activate")
    args = cli.parse_args()
    if args.activate:
        print(activate(args.root, args.activate))
    else:
        print(refresh(args.root, args.offline))
