"""Comprehensive unit and CLI contract tests for benchmarks/run_eval.py (Dec 25 Protocol v1)."""

from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BENCH_DIR = PROJECT_ROOT / "benchmarks"
if str(BENCH_DIR) not in sys.path:
    sys.path.insert(0, str(BENCH_DIR))

import run_eval  # noqa: E402

from scut_insight.models import Article, Passage  # noqa: E402
from scut_insight.storage import compute_corpus_sha256  # noqa: E402


class _MockEncoder:
    """Deterministic float32 unit-vector encoder for fast offline unit tests."""

    def __init__(self, vocab_vectors: dict[str, list[float]]) -> None:
        self.vocab_vectors = vocab_vectors
        self.embedding_dim = len(next(iter(vocab_vectors.values())))
        self.device = "cpu"
        self.model_dir = Path("mock://encoder")
        self.torch_num_threads = 1
        self.file_sha256 = {"mock": "0" * 64}
        self.encode_calls = 0

    def count_truncated(self, texts: list[str]) -> int:
        return 0

    def encode(self, texts: list[str], batch_size: int = 32) -> np.ndarray:
        self.encode_calls += 1
        vecs: list[np.ndarray] = []
        for t in texts:
            low = t.lower()
            v = np.zeros(self.embedding_dim, dtype=np.float32)
            for token, raw_vec in self.vocab_vectors.items():
                if token in low:
                    v += np.asarray(raw_vec, dtype=np.float32)
            norm = float(np.linalg.norm(v))
            if norm == 0.0:
                v[0] = 1.0
                norm = 1.0
            vecs.append(v / norm)
        return np.vstack(vecs).astype(np.float32)


def _write_mini_corpus(tmp_path: Path, articles: list[Article]) -> tuple[Path, Path, str]:
    csha = compute_corpus_sha256(articles)
    payload = {
        "corpus_version": "mini-v1",
        "corpus_sha256": csha,
        "articles": [
            {**a.to_api_dict(), "content_hash": a.content_hash or f"h-{a.article_id}"}
            for a in articles
        ],
    }
    corpus_path = tmp_path / "mini_corpus.json"
    corpus_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    file_sha = run_eval.sha256_file(corpus_path)

    cfg = json.loads((BENCH_DIR / "config.v1.json").read_text(encoding="utf-8"))
    cfg["corpus"] = {
        "data_baseline_commit": "test-commit",
        "corpus_version": "mini-v1",
        "parser_version": "bs4-scut-v1.1",
        "corpus_sha256": csha,
        "corpus_json_file_sha256": file_sha,
        "corpus_db_file_sha256": None,
        "expected_article_count": len(articles),
        "expected_passage_count": sum(len(a.passages) for a in articles),
    }
    cfg["timing"]["warmup_rounds"] = 1
    cfg["timing"]["timed_repeats"] = 2
    cfg_path = tmp_path / "config.mini.json"
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    return corpus_path, cfg_path, csha


def _make_article(
    aid: str,
    passages: list[str],
    *,
    topic: str = "科研进展",
    pub_date: str = "2026-11-10",
) -> Article:
    return Article(
        article_id=aid,
        title=f"Title {aid}",
        publication_date=pub_date,
        publication_date_raw=pub_date,
        date_source="list",
        source_url=f"https://www.scut.edu.cn/en/{aid}/page.htm",
        canonical_url=f"https://www.scut.edu.cn/en/{aid}/page.htm",
        topic=topic,
        topic_source="rule",
        brief=passages[0],
        keywords=[],
        keyword_source="rule",
        passages=[Passage(passage_id=f"{aid}-v1-p{i}", ordinal=i, text=t) for i, t in enumerate(passages, start=1)],
        body_version=1,
        content_hash=f"hash-{aid}",
        parser_version="bs4-scut-v1.1",
    )


def test_first_sentence_extraction_rules() -> None:
    assert (
        run_eval.extract_first_sentence("First sentence here. Second sentence here.")
        == "First sentence here."
    )
    assert (
        run_eval.extract_first_sentence('Theme was "Future Dreams." Next sentence.')
        == 'Theme was "Future Dreams."'
    )
    assert (
        run_eval.extract_first_sentence("Theme was “Towards Dreams”.")
        == "Theme was “Towards Dreams”."
    )
    assert (
        run_eval.extract_first_sentence("Attracting 1.7 million viewers globally! More info.")
        == "Attracting 1.7 million viewers globally!"
    )
    assert (
        run_eval.extract_first_sentence("No terminal punctuation at all")
        == "No terminal punctuation at all"
    )
    # Abbreviation followed by space intentionally splits per frozen contract rule
    assert (
        run_eval.extract_first_sentence("The U.S. News Subject Rankings listed 35 disciplines.")
        == "The U.S."
    )


def test_percentile_linear_matches_numpy() -> None:
    vals = [10.0, 2.5, 5.0, 1.0, 99.0, 12.0, 7.5]
    for q in (0.0, 0.25, 0.5, 0.75, 0.95, 1.0):
        expected = float(np.percentile(vals, q * 100.0, method="linear"))
        got = run_eval.percentile_linear(vals, q)
        assert got is not None
        assert math.isclose(got, expected, rel_tol=1e-12, abs_tol=1e-12)


def test_e1_to_e5_ranking_tie_break_filters_rrf_and_chinese(tmp_path: Path) -> None:
    # Create 12 articles so we also verify E5 fuses full lists BEFORE top-10 truncation
    articles = [
        _make_article(
            "a01",
            ["Alpha quantum battery breakthrough achieved.", "Second paragraph details."],
            topic="科研进展",
            pub_date="2026-10-01",
        ),
        _make_article(
            "a02",
            ["Alpha quantum battery breakthrough achieved.", "Different trailing note."],
            topic="科研进展",
            pub_date="2026-10-02",
        ),
        _make_article(
            "a03",
            ["Choral showcase in Beijing arts center.", "Forty three singers performed."],
            topic="校园活动",
            pub_date="2026-12-01",
        ),
    ]
    for idx in range(4, 13):
        articles.append(
            _make_article(
                f"a{idx:02d}",
                [f"General filler research article number {idx} about engineering."],
                topic="科研进展",
                pub_date="2026-11-15",
            )
        )

    corpus_path, cfg_path, csha = _write_mini_corpus(tmp_path, articles)

    # Queries: tie-break query, pure Chinese query, and filtered query
    queries = [
        {
            "query_id": "q1-tie",
            "query": "alpha quantum battery",
            "language": "en",
            "filters": {"topic": None, "date_from": None, "date_to": None},
        },
        {
            "query_id": "q2-zh",
            "query": "北京合唱演出",
            "language": "zh",
            "filters": {"topic": None, "date_from": None, "date_to": None},
        },
        {
            "query_id": "q3-date",
            "query": "alpha quantum battery",
            "language": "en",
            "filters": {"topic": "科研进展", "date_from": "2026-10-02", "date_to": "2026-10-02"},
        },
    ]
    q_path = tmp_path / "queries.jsonl"
    run_eval.write_jsonl(q_path, queries)

    qrels = [
        {
            "query_id": "q1-tie",
            "corpus_sha256": csha,
            "group_id": "g1",
            "stratum": "exact",
            "answerable": True,
            "requires_evidence": True,
            "articles": [{"article_id": "a01", "grade": 2}, {"article_id": "a02", "grade": 1}],
            "facts": [{"fact_id": "f1", "description": "quantum battery"}],
            "acceptable_sets": [
                [
                    {
                        "article_id": "a01",
                        "passage_id": "a01-v1-p1",
                        "quote": "Alpha quantum battery breakthrough achieved.",
                        "fact_ids": ["f1"],
                    }
                ]
            ],
        },
        {
            "query_id": "q2-zh",
            "corpus_sha256": csha,
            "group_id": "g2",
            "stratum": "paraphrase",
            "answerable": True,
            "requires_evidence": True,
            "articles": [{"article_id": "a03", "grade": 2}],
            "facts": [{"fact_id": "f1", "description": "Beijing choral showcase"}],
            "acceptable_sets": [
                [
                    {
                        "article_id": "a03",
                        "passage_id": "a03-v1-p1",
                        "quote": "Choral showcase in Beijing arts center.",
                        "fact_ids": ["f1"],
                    }
                ]
            ],
        },
        {
            "query_id": "q3-date",
            "corpus_sha256": csha,
            "group_id": "g3",
            "stratum": "time",
            "answerable": True,
            "requires_evidence": True,
            "articles": [{"article_id": "a02", "grade": 2}],
            "facts": [{"fact_id": "f1", "description": "a02 battery"}],
            "acceptable_sets": [
                [
                    {
                        "article_id": "a02",
                        "passage_id": "a02-v1-p1",
                        "quote": "Alpha quantum battery breakthrough achieved.",
                        "fact_ids": ["f1"],
                    }
                ]
            ],
        },
    ]
    qrels_path = tmp_path / "qrels.jsonl"
    run_eval.write_jsonl(qrels_path, qrels)

    encoder = _MockEncoder(
        {
            "quantum": [1.0, 0.0, 0.0],
            "choral": [0.0, 1.0, 0.0],
            "合唱": [0.0, 1.0, 0.0],
            "engineering": [0.0, 0.0, 1.0],
        }
    )

    run_dir = tmp_path / "run_out"
    meta = run_eval.execute_rank(
        corpus_path=corpus_path,
        queries_path=q_path,
        config_path=cfg_path,
        out_dir=run_dir,
        run_id="unit-test-run",
        encoder_override=encoder,
    )
    assert meta["prediction_row_count"] == 15  # 3 queries * 5 methods
    # E4 + E5 each run without query cache: 1 passage encode + (warmup 1 + timed 2) * 3 queries * 2 dense methods = 1 + 18 = 19
    assert encoder.encode_calls == 19

    preds = {
        (r["query_id"], r["method"]): r
        for r in run_eval.read_jsonl(run_dir / "predictions.jsonl", "predictions")
    }

    # Exact tie on E3 passage BM25 between a01 and a02 -> article_id ASC puts a01 first
    e3_tie = preds[("q1-tie", "E3")]["results"]
    assert [r["article_id"] for r in e3_tie[:2]] == ["a01", "a02"]
    assert math.isclose(e3_tie[0]["score"], e3_tie[1]["score"], rel_tol=1e-12)

    # E5 RRF math for a01 (e3_rank=1, e4_rank=1) -> 2 / 61
    e5_tie = preds[("q1-tie", "E5")]["results"][0]
    assert e5_tie["article_id"] == "a01"
    assert e5_tie["components"]["e3_rank"] == 1
    assert e5_tie["components"]["e4_rank"] == 1
    assert math.isclose(e5_tie["score"], 2.0 / 61.0, rel_tol=1e-12)

    # Pure Chinese query: E1/E2/E3 empty+abstained, E4/E5 rank a03 first (E5 has e3_rank=None)
    for m in ("E1", "E2", "E3"):
        row = preds[("q2-zh", m)]
        assert row["status"] == "empty"
        assert row["abstained"] is True
        assert row["results"] == []
    assert preds[("q2-zh", "E4")]["results"][0]["article_id"] == "a03"
    e5_zh = preds[("q2-zh", "E5")]["results"][0]
    assert e5_zh["article_id"] == "a03"
    assert e5_zh["components"]["e3_rank"] is None
    assert e5_zh["components"]["e4_rank"] == 1
    assert math.isclose(e5_zh["score"], 1.0 / 61.0, rel_tol=1e-12)

    # Date filter excludes a01 (2026-10-01), keeps only a02 (2026-10-02)
    for m in ("E1", "E2", "E3", "E4", "E5"):
        res = preds[("q3-date", m)]["results"]
        assert [r["article_id"] for r in res] == ["a02"]

    # Score full run
    score_dir = run_dir / "score"
    summary = run_eval.execute_score(
        run_dir=run_dir, qrels_path=qrels_path, out_dir=score_dir, corpus_path=corpus_path
    )
    assert summary["methods"]["E5"]["overall"]["article_hit_at_3"]["numerator"] == 3
    assert summary["methods"]["E5"]["overall"]["article_hit_at_3"]["denominator"] == 3
    assert summary["methods"]["E5"]["overall"]["evidence_supported"]["numerator"] == 3
    assert summary["methods"]["E3"]["by_language"]["zh"]["article_hit_at_3"]["numerator"] == 0
    assert summary["methods"]["E5"]["by_language"]["zh"]["article_hit_at_3"]["numerator"] == 1
    assert (score_dir / "scores.jsonl").is_file()
    assert (score_dir / "summary.json").is_file()
    assert (score_dir / "summary.md").is_file()
    assert (score_dir / "metadata.json").is_file()


def test_ndcg_evidence_miss_and_unanswerable_scoring(tmp_path: Path) -> None:
    articles = [
        _make_article("a01", ["The U.S. News ranking listed 35 subjects."]),
        _make_article("a02", ["Unrelated filler article about campus life."]),
    ]
    corpus_path, cfg_path, csha = _write_mini_corpus(tmp_path, articles)
    queries = [
        {
            "query_id": "q-abbrev",
            "query": "ranking listed subjects",
            "language": "en",
            "filters": {"topic": None, "date_from": None, "date_to": None},
        },
        {
            "query_id": "q-unans",
            "query": "nonexistent tuition schedule",
            "language": "en",
            "filters": {"topic": None, "date_from": None, "date_to": None},
        },
    ]
    q_path = tmp_path / "queries.jsonl"
    run_eval.write_jsonl(q_path, queries)

    qrels = [
        {
            "query_id": "q-abbrev",
            "corpus_sha256": csha,
            "group_id": "g-ab",
            "stratum": "exact",
            "answerable": True,
            "requires_evidence": True,
            "articles": [{"article_id": "a01", "grade": 2}],
            "facts": [{"fact_id": "f1", "description": "35 subjects"}],
            "acceptable_sets": [
                [
                    {
                        "article_id": "a01",
                        "passage_id": "a01-v1-p1",
                        "quote": "The U.S. News ranking listed 35 subjects.",
                        "fact_ids": ["f1"],
                    }
                ]
            ],
        },
        {
            "query_id": "q-unans",
            "corpus_sha256": csha,
            "group_id": "g-un",
            "stratum": "unanswerable",
            "answerable": False,
            "requires_evidence": False,
            "articles": [],
            "facts": [],
            "acceptable_sets": [],
        },
    ]
    qrels_path = tmp_path / "qrels.jsonl"
    run_eval.write_jsonl(qrels_path, qrels)

    encoder = _MockEncoder({"ranking": [1.0, 0.0], "campus": [0.0, 1.0]})
    run_dir = tmp_path / "run_abbrev"
    run_eval.execute_rank(
        corpus_path=corpus_path,
        queries_path=q_path,
        config_path=cfg_path,
        out_dir=run_dir,
        encoder_override=encoder,
    )
    score_dir = run_dir / "score"
    summary = run_eval.execute_score(
        run_dir=run_dir, qrels_path=qrels_path, out_dir=score_dir, corpus_path=corpus_path
    )
    srows = {
        (r["query_id"], r["method"]): r
        for r in run_eval.read_jsonl(score_dir / "scores.jsonl", "scores")
    }
    # Because "The U.S." truncates early, article hits at rank 1 but evidence_supported is False!
    assert srows[("q-abbrev", "E3")]["article_hit_at_3"] is True
    assert srows[("q-abbrev", "E3")]["evidence_supported"] is False
    assert srows[("q-abbrev", "E3")]["article_hit_evidence_miss"] is True
    assert srows[("q-abbrev", "E3")]["unanswerable_false_answer"] is None

    # Unanswerable: E3 returned empty (abstained=True -> false_answer=False), E4 returned candidates (false_answer=True)
    assert srows[("q-unans", "E3")]["article_hit_at_3"] is None
    assert srows[("q-unans", "E3")]["ndcg_at_5"] is None
    assert srows[("q-unans", "E3")]["unanswerable_false_answer"] is False
    assert srows[("q-unans", "E4")]["unanswerable_false_answer"] is True
    assert summary["methods"]["E3"]["overall"]["unanswerable_abstained"]["numerator"] == 1
    assert summary["methods"]["E4"]["overall"]["unanswerable_false_answer"]["numerator"] == 1


@pytest.mark.parametrize(
    "bad_query",
    [
        {"query_id": "q1", "query": "ok", "language": "en", "filters": {"topic": "未知分类", "date_from": None, "date_to": None}},
        {"query_id": "q1", "query": "ok", "language": "en", "filters": {"topic": None, "date_from": "2026-02-30", "date_to": None}},
        {"query_id": "q1", "query": "ok", "language": "en", "filters": {"topic": None, "date_from": "2026-11-30", "date_to": "2026-11-01"}},
        {"query_id": "q1", "query": "ok", "language": "en", "filters": {"topic": None, "extra_key": 1}},
        {"query_id": "q1", "query": "   ", "language": "en", "filters": {"topic": None, "date_from": None, "date_to": None}},
        {"query_id": "q1", "query": "ok", "language": "fr", "filters": {"topic": None, "date_from": None, "date_to": None}},
    ],
)
def test_invalid_queries_fail_strictly(tmp_path: Path, bad_query: dict[str, Any]) -> None:
    cfg, _ = run_eval.load_config(BENCH_DIR / "config.v1.json")
    q_path = tmp_path / "bad_queries.jsonl"
    run_eval.write_jsonl(q_path, [bad_query])
    with pytest.raises(run_eval.EvalError):
        run_eval.load_and_validate_queries(q_path, cfg)


def test_missing_offline_model_exits_nonzero_without_partial_output(tmp_path: Path) -> None:
    out_dir = tmp_path / "should_not_exist"
    missing_model = tmp_path / "no_such_model_dir"
    proc = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "rank",
            "--corpus",
            str(PROJECT_ROOT / "data/samples/corpus_frozen.json"),
            "--queries",
            str(BENCH_DIR / "dev/queries.jsonl"),
            "--config",
            str(BENCH_DIR / "config.v1.json"),
            "--model-dir",
            str(missing_model),
            "--out",
            str(out_dir),
        ],
        capture_output=True,
        text=True,
    )
    assert proc.returncode != 0
    assert "Offline model directory not found" in proc.stderr
    assert not out_dir.exists()


def test_score_rejects_nan_cross_article_and_incomplete_runs(tmp_path: Path) -> None:
    articles = [
        _make_article("a01", ["First article text here."]),
        _make_article("a02", ["Second article text here."]),
    ]
    corpus_path, _cfg_path, csha = _write_mini_corpus(tmp_path, articles)
    qrels_path = tmp_path / "qrels.jsonl"
    run_eval.write_jsonl(
        qrels_path,
        [
            {
                "query_id": "q1",
                "corpus_sha256": csha,
                "group_id": "g1",
                "stratum": "exact",
                "answerable": True,
                "requires_evidence": True,
                "articles": [{"article_id": "a01", "grade": 2}],
                "facts": [{"fact_id": "f1", "description": "first"}],
                "acceptable_sets": [
                    [{"article_id": "a01", "passage_id": "a01-v1-p1", "quote": "First article text here.", "fact_ids": ["f1"]}]
                ],
            }
        ],
    )

    def _make_run(rows_text: str) -> Path:
        rdir = tmp_path / f"run_{abs(hash(rows_text)) % 100000}"
        rdir.mkdir(parents=True, exist_ok=True)
        pred_file = rdir / "predictions.jsonl"
        pred_file.write_text(rows_text, encoding="utf-8")
        run_eval.write_json(
            rdir / "metadata.json",
            {
                "corpus_sha256": csha,
                "corpus_path": str(corpus_path),
                "predictions_sha256": run_eval.sha256_file(pred_file),
            },
        )
        return rdir

    # 1) NaN score rejected at JSON parse time
    bad_nan = (
        f'{{"run_id":"r1","query_id":"q1","method":"E1","corpus_sha256":"{csha}",'
        '"status":"ranked","abstained":false,'
        '"results":[{"rank":1,"article_id":"a01","score":NaN,"shown_evidence":[],"components":{}}],'
        '"timing_ms":[1.0]}\n'
    )
    with pytest.raises(run_eval.EvalError, match="Non-standard JSON"):
        run_eval.execute_score(run_dir=_make_run(bad_nan), qrels_path=qrels_path, out_dir=tmp_path / "s1", corpus_path=corpus_path)

    # 2) Cross-article passage_id rejected
    cross_rows = [
        {
            "run_id": "r1",
            "query_id": "q1",
            "method": m,
            "corpus_sha256": csha,
            "status": "ranked",
            "abstained": False,
            "results": [
                {
                    "rank": 1,
                    "article_id": "a01",
                    "score": 1.0,
                    "shown_evidence": [{"passage_id": "a02-v1-p1", "quote": "Second article text here."}],
                    "components": {},
                }
            ],
            "timing_ms": [1.0],
        }
        for m in run_eval.ALL_METHODS
    ]
    rdir_cross = tmp_path / "run_cross"
    rdir_cross.mkdir()
    pred_cross = rdir_cross / "predictions.jsonl"
    run_eval.write_jsonl(pred_cross, cross_rows)
    run_eval.write_json(
        rdir_cross / "metadata.json",
        {
            "corpus_sha256": csha,
            "corpus_path": str(corpus_path),
            "predictions_sha256": run_eval.sha256_file(pred_cross),
        },
    )
    with pytest.raises(run_eval.EvalError, match="cross-article"):
        run_eval.execute_score(run_dir=rdir_cross, qrels_path=qrels_path, out_dir=tmp_path / "s2", corpus_path=corpus_path)

    # 3) Incomplete run (missing E5) rejected in full mode
    rdir_inc = tmp_path / "run_inc"
    rdir_inc.mkdir()
    for r in cross_rows:
        r["results"][0]["shown_evidence"] = [{"passage_id": "a01-v1-p1", "quote": "First article text here."}]
    pred_inc = rdir_inc / "predictions.jsonl"
    run_eval.write_jsonl(pred_inc, cross_rows[:4])
    run_eval.write_json(
        rdir_inc / "metadata.json",
        {
            "corpus_sha256": csha,
            "corpus_path": str(corpus_path),
            "predictions_sha256": run_eval.sha256_file(pred_inc),
        },
    )
    with pytest.raises(run_eval.EvalError, match="Incomplete run"):
        run_eval.execute_score(run_dir=rdir_inc, qrels_path=qrels_path, out_dir=tmp_path / "s3", corpus_path=corpus_path)


def test_score_verifies_predictions_sha256_and_supports_cross_machine_copy(tmp_path: Path) -> None:
    """Regression #1: tampered timing_ms or missing predictions_sha256 fails atomically; intact copied run scores cleanly."""
    ref_dir = PROJECT_ROOT / "runs/dev"
    qrels_path = BENCH_DIR / "dev/qrels.jsonl"
    frozen_corpus = PROJECT_ROOT / "data/samples/corpus_frozen.json"

    # A) Tamper timing_ms in predictions.jsonl while preserving old predictions_sha256
    tampered_dir = tmp_path / "tampered_timing"
    tampered_dir.mkdir()
    rows = [json.loads(line) for line in (ref_dir / "predictions.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    meta = json.loads((ref_dir / "metadata.json").read_text(encoding="utf-8"))
    rows[0]["timing_ms"] = [v + 10000.0 for v in rows[0]["timing_ms"]]
    run_eval.write_jsonl(tampered_dir / "predictions.jsonl", rows)
    run_eval.write_json(tampered_dir / "metadata.json", meta)

    tampered_out = tampered_dir / "score"
    proc_tampered = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "score",
            "--run",
            str(tampered_dir),
            "--qrels",
            str(qrels_path),
            "--out",
            str(tampered_out),
        ],
        capture_output=True,
        text=True,
    )
    assert proc_tampered.returncode != 0
    assert "predictions.jsonl SHA-256 mismatch" in proc_tampered.stderr
    assert not tampered_out.exists()

    # B) Missing predictions_sha256 in metadata.json
    missing_sha_dir = tmp_path / "missing_sha"
    missing_sha_dir.mkdir()
    (missing_sha_dir / "predictions.jsonl").write_bytes((ref_dir / "predictions.jsonl").read_bytes())
    meta_no_sha = dict(meta)
    meta_no_sha.pop("predictions_sha256", None)
    run_eval.write_json(missing_sha_dir / "metadata.json", meta_no_sha)

    missing_out = missing_sha_dir / "score"
    proc_missing = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "score",
            "--run",
            str(missing_sha_dir),
            "--qrels",
            str(qrels_path),
            "--out",
            str(missing_out),
        ],
        capture_output=True,
        text=True,
    )
    assert proc_missing.returncode != 0
    assert "predictions_sha256" in proc_missing.stderr
    assert not missing_out.exists()

    # C) Control: intact cross-machine copy (different dir, stale corpus_path, explicit --corpus) succeeds
    copied_dir = tmp_path / "copied_cross_machine"
    copied_dir.mkdir()
    (copied_dir / "predictions.jsonl").write_bytes((ref_dir / "predictions.jsonl").read_bytes())
    meta_copied = dict(meta)
    meta_copied["corpus_path"] = "/nonexistent/other-machine/corpus_frozen.json"
    run_eval.write_json(copied_dir / "metadata.json", meta_copied)

    copied_out = copied_dir / "score"
    proc_ok = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "score",
            "--run",
            str(copied_dir),
            "--qrels",
            str(qrels_path),
            "--corpus",
            str(frozen_corpus),
            "--out",
            str(copied_out),
        ],
        capture_output=True,
        text=True,
    )
    assert proc_ok.returncode == 0, proc_ok.stderr
    assert (copied_out / "summary.json").is_file()
    assert (copied_out / "scores.jsonl").read_text(encoding="utf-8") == (ref_dir / "score/scores.jsonl").read_text(encoding="utf-8")


def test_score_requires_resolvable_corpus_and_validates_explicit_corpus(tmp_path: Path) -> None:
    """Regression #2: missing corpus_path fails with --corpus hint and publishes nothing; explicit --corpus catches non-verbatim quote."""
    ref_dir = PROJECT_ROOT / "runs/dev"
    qrels_path = BENCH_DIR / "dev/qrels.jsonl"
    frozen_corpus = PROJECT_ROOT / "data/samples/corpus_frozen.json"

    bad_dir = tmp_path / "unresolved_corpus"
    bad_dir.mkdir()
    rows = [json.loads(line) for line in (ref_dir / "predictions.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    meta = json.loads((ref_dir / "metadata.json").read_text(encoding="utf-8"))
    meta["corpus_path"] = str(bad_dir / "absent-corpus.json")
    rows[0]["results"][0]["shown_evidence"][0]["quote"] = "Independent reviewer non-source placeholder."
    pred_file = bad_dir / "predictions.jsonl"
    run_eval.write_jsonl(pred_file, rows)
    meta["predictions_sha256"] = run_eval.sha256_file(pred_file)
    run_eval.write_json(bad_dir / "metadata.json", meta)

    out_unresolved = bad_dir / "score_unresolved"
    proc_unresolved = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "score",
            "--run",
            str(bad_dir),
            "--qrels",
            str(qrels_path),
            "--out",
            str(out_unresolved),
        ],
        capture_output=True,
        text=True,
    )
    assert proc_unresolved.returncode != 0
    assert "--corpus" in proc_unresolved.stderr
    assert not out_unresolved.exists()

    out_explicit = bad_dir / "score_explicit"
    proc_explicit = subprocess.run(
        [
            sys.executable,
            str(BENCH_DIR / "run_eval.py"),
            "score",
            "--run",
            str(bad_dir),
            "--qrels",
            str(qrels_path),
            "--corpus",
            str(frozen_corpus),
            "--out",
            str(out_explicit),
        ],
        capture_output=True,
        text=True,
    )
    assert proc_explicit.returncode != 0
    assert "not verbatim" in proc_explicit.stderr
    assert not out_explicit.exists()


def test_real_frozen_json_and_sqlite_corpus_verify_identically() -> None:
    cfg, _ = run_eval.load_config(BENCH_DIR / "config.v1.json")
    c_json = run_eval.load_and_verify_corpus(PROJECT_ROOT / "data/samples/corpus_frozen.json", cfg["corpus"])
    c_db = run_eval.load_and_verify_corpus(PROJECT_ROOT / "data/processed/scut_insight.db", cfg["corpus"])
    assert c_json.corpus_sha256 == c_db.corpus_sha256 == "9c5ca3460d7c4b51fbe203d63d024189d9b7412d3741d857903ac1c855f6b6e9"
    assert len(c_json.articles) == len(c_db.articles) == 60
    assert len(c_json.passage_by_id) == len(c_db.passage_by_id) == 195


def test_public_dev_dataset_contract_compliance() -> None:
    cfg, _ = run_eval.load_config(BENCH_DIR / "config.v1.json")
    corpus = run_eval.load_and_verify_corpus(PROJECT_ROOT / "data/samples/corpus_frozen.json", cfg["corpus"])
    queries, _ = run_eval.load_and_validate_queries(BENCH_DIR / "dev/queries.jsonl", cfg)
    qrels, _ = run_eval.load_and_validate_qrels(
        BENCH_DIR / "dev/qrels.jsonl", expected_corpus_sha256=corpus.corpus_sha256, corpus=corpus
    )
    assert {q.query_id for q in queries} == set(qrels.keys())
    group_ids = [r["group_id"] for r in qrels.values()]
    assert len(group_ids) == len(set(group_ids)), "Dev set must be deduplicated by group_id"
    assert {r["stratum"] for r in qrels.values()} == {"exact", "paraphrase", "time", "unanswerable"}
    assert {q.language for q in queries} == {"en", "zh"}
    assert not (BENCH_DIR / "latest_report.json").exists()
