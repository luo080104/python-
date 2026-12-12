"""Publication claims must remain tied to the exact original passage."""

import json

import pytest

from reports.course.verify_evidence import ROOT, verify


def sample():
    data = json.loads((ROOT / "data/samples/corpus_frozen.json").read_text(encoding="utf8"))
    article = data["articles"][0]
    passage = article["passages"][0]
    quote = {k: article[k] for k in ("article_id", "title", "publication_date", "source_url", "content_hash")}
    quote.update(passage_id=passage["passage_id"], start=0, end=20, text=passage["text"][:20])
    return dict(format="scut-evidence-v1", corpus_version=data["corpus_version"],
                corpus_sha256=data["corpus_sha256"], quotes=[quote])


def test_export_and_duplicate():
    data = sample()
    assert verify(data) == 1
    data["quotes"] *= 2
    with pytest.raises(ValueError, match="duplicate"):
        verify(data)


@pytest.mark.parametrize("field,value", [
    ("article_id", "other"), ("source_url", None), ("passage_id", "old"),
    ("text", "altered"), ("start", False), ("end", 100000), ("content_hash", ""),
])
def test_reject_changed_reference(field, value):
    data = sample()
    data["quotes"][0][field] = value
    with pytest.raises(ValueError):
        verify(data)


def test_reject_wrong_snapshot():
    data = sample()
    data["corpus_sha256"] = "0" * 64
    with pytest.raises(ValueError, match="Corpus"):
        verify(data)
