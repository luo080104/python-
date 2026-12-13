from scut_insight.retrieval import SearchEngine
from scut_insight.semantic import hybrid_search


def test_hybrid_without_model_and_quoted_mode():
    engine = SearchEngine([])
    result = hybrid_search(engine, None, "巴里")
    assert result["fallback"] == "unavailable"
    assert result["method"] == "bm25"
    assert hybrid_search(engine, None, '"Bari"')["fallback"] == "literal"


def test_rebuilt_and_faulty_indexes_are_ignored():
    class Broken:
        version = 'old'

        def merge(self, *args):
            raise RuntimeError("test")

    for version in ("old", "new"):
        result = hybrid_search(SearchEngine([], version), Broken(), "无关")
        assert result["method"] == "bm25" and result["fallback"] == "unavailable"
