"""Verify the portable edition, the static directory and their source snapshot."""
from __future__ import annotations

import base64
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "build/site"
SRC = ROOT / "src"
MIME = {".woff2": "font/woff2", ".webp": "image/webp", ".mp4": "video/mp4"}


def check() -> None:
    if not __debug__:
        raise RuntimeError("Run the checks with Python assertions enabled.")
    hashes = json.loads((ROOT / "qa/reference-hashes.json").read_text(encoding="utf-8"))
    for name, reference in hashes.items():
        assert hashlib.sha256((SRC / name).read_bytes()).hexdigest() == reference, name

    data = json.loads((SRC / "news.json").read_text(encoding="utf-8"))
    source = json.loads((SRC / "source-index.json").read_text(encoding="utf-8"))
    assert data["corpus_sha256"] == "dd37dac278b5498318ecb39a30c4ee75ed1f41ad0c4aaabb494de0dde36a2e38"
    assert len(data["articles"]) == len(source) == 117
    articles, passages = set(), set()
    sentences = 0
    for article in data["articles"]:
        key = article["article_id"]
        assert key not in articles and key in source
        articles.add(key)
        url = urlsplit(article["source_url"])
        assert url.scheme == "https" and (url.hostname or "").endswith(".scut.edu.cn")
        for row in article["passages"]:
            pid = row["passage_id"]
            assert pid not in passages and pid in source[key]["markup"]
            passages.add(pid)
            last = 0
            for start, end in data["index"]["spans"][pid]:
                assert last <= start < end <= len(row["text"])
                assert not row["text"][last:start].strip()
                last = end
                sentences += 1
            assert not row["text"][last:].strip()
    assert (len(passages), sentences) == (412, 874)

    page = (SITE / "index.html").read_text(encoding="utf-8")
    assert not re.search(r'<(?:script|link|img|video)[^>]*(?:src|href)="https?://', page)
    assert not re.search(r"(?<!\d)20(?:26|25)\d{8}(?!\d)", page)
    assert "switchCampusView" in page and "sunrise-btn" not in page
    assert {item.name for item in SITE.iterdir()} == {"index.html", "art"}
    assets = sorted((SITE / "art").iterdir())
    assert len(assets) == 15
    for path in assets:
        rel = path.relative_to(SITE).as_posix()
        assert (SRC / rel).read_bytes() == path.read_bytes() and rel in page
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        page = page.replace(rel, f"data:{MIME[path.suffix]};base64,{encoded}")
    assert page == (ROOT / "release/SCUT-Insight-Fusion.html").read_text(encoding="utf-8")
    print(f"{len(articles)} articles, {len(passages)} passages, {sentences} sentences")
    print("Static files and portable HTML match. All 15 assets verified.")


if __name__ == "__main__":
    check()
