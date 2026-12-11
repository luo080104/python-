#!/usr/bin/env python3
"""SCUT Insight Dec 25 Independent Retrieval Benchmark Runner (Protocol v1).

Implements the exact public contract in CONTRACT.md:
- `prepare-model`: download & verify pinned `intfloat/multilingual-e5-small` snapshot.
- `rank`: strictly offline E1-E5 ranking + fixed first-sentence evidence extraction
  + serial latency measurement (2 warmup rounds, 5 timed repeats, no query cache).
- `score`: strict validation + per-query scoring (`scores.jsonl`), aggregated summary
  (`summary.json`, `summary.md`), and provenance (`metadata.json`).

All outputs are written to a sibling staging directory and atomically published only
after full validation succeeds; any invalid input, hash mismatch, missing offline model,
unknown method, or incomplete run exits non-zero.
"""

from __future__ import annotations

import argparse
import hashlib
import inspect
import json
import math
import os
import platform
import re
import shutil
import statistics
import subprocess
import sys
import time
import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import linear_kernel

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = PROJECT_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from scut_insight.models import Article, Passage  # noqa: E402
from scut_insight.retrieval import tokenize  # noqa: E402
from scut_insight.storage import CorpusStore, compute_corpus_sha256  # noqa: E402

ALL_METHODS: tuple[str, ...] = ("E1", "E2", "E3", "E4", "E5")
VALID_STRATA: frozenset[str] = frozenset({"exact", "paraphrase", "time", "unanswerable"})
ALLOWED_FILTER_KEYS: frozenset[str] = frozenset({"topic", "date_from", "date_to"})
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DEFAULT_SENTENCE_END_REGEX = r'[.?!](?:["\'\u201d\u2019]+)?(?=\s|$)'


class EvalError(RuntimeError):
    """Raised when contract validation or execution fails."""


# ---------------------------------------------------------------------------
# Generic Helpers
# ---------------------------------------------------------------------------


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def ensure_finite(value: float, label: str = "value") -> float:
    val = float(value)
    if math.isnan(val) or math.isinf(val):
        raise EvalError(f"Non-finite numeric value detected for {label}: {value!r}")
    return val


def validate_iso_date(value: Any, field_name: str) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not ISO_DATE_RE.match(value):
        raise EvalError(f"Invalid ISO date for {field_name}: {value!r} (expected YYYY-MM-DD or null)")
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise EvalError(f"Non-existent calendar date for {field_name}: {value!r}") from exc
    return value


def get_git_commit() -> str:
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "HEAD"],
            cwd=str(PROJECT_ROOT),
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return out or "unknown"
    except Exception:
        return "unknown"


def get_git_dirty() -> bool | None:
    try:
        out = subprocess.check_output(
            ["git", "status", "--porcelain", "--untracked-files=no"],
            cwd=str(PROJECT_ROOT),
            stderr=subprocess.DEVNULL,
            text=True,
        )
        return bool(out.strip())
    except Exception:
        return None


def get_package_versions() -> dict[str, str | None]:
    import importlib.metadata as meta

    pkgs = [
        "numpy",
        "scikit-learn",
        "torch",
        "transformers",
        "huggingface-hub",
        "safetensors",
        "tokenizers",
        "beautifulsoup4",
    ]
    versions: dict[str, str | None] = {"python": platform.python_version()}
    for pkg in pkgs:
        try:
            versions[pkg] = meta.version(pkg)
        except meta.PackageNotFoundError:
            versions[pkg] = None
    return versions


def percentile_linear(values: list[float], q: float) -> float | None:
    """Linear interpolation percentile (Type 7 / numpy default), q in [0, 1]."""
    if not values:
        return None
    if not (0.0 <= q <= 1.0):
        raise ValueError(f"Quantile q must be in [0, 1], got {q}")
    xs = sorted(float(v) for v in values)
    n = len(xs)
    if n == 1:
        return xs[0]
    pos = (n - 1) * q
    lo = math.floor(pos)
    hi = math.ceil(pos)
    if lo == hi:
        return xs[lo]
    frac = pos - lo
    return xs[lo] + frac * (xs[hi] - xs[lo])


def extract_first_sentence(text: str, sentence_end_regex: str = DEFAULT_SENTENCE_END_REGEX) -> str:
    """Frozen first-sentence rule from CONTRACT.md.

    Takes verbatim prefix up to the first sentence-ending punctuation (. ? !) followed
    by whitespace or end-of-passage, keeping immediately following closing quotes.
    If no sentence-ending punctuation exists, returns the entire passage verbatim.
    """
    m = re.search(sentence_end_regex, text)
    if m is None:
        return text
    return text[: m.end()]


def atomic_publish_dir(staging_dir: Path, target_dir: Path) -> None:
    """Atomically publish a fully validated staging directory to target_dir."""
    target_dir = target_dir.resolve()
    target_dir.parent.mkdir(parents=True, exist_ok=True)
    backup_dir: Path | None = None
    if target_dir.exists():
        backup_dir = target_dir.parent / f".{target_dir.name}.bak.{os.getpid()}.{uuid.uuid4().hex[:8]}"
        os.replace(target_dir, backup_dir)
    try:
        os.replace(staging_dir, target_dir)
    except Exception:
        if backup_dir is not None and backup_dir.exists() and not target_dir.exists():
            os.replace(backup_dir, target_dir)
        raise
    else:
        if backup_dir is not None and backup_dir.exists():
            shutil.rmtree(backup_dir, ignore_errors=True)


def write_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    lines = [json.dumps(row, ensure_ascii=False, allow_nan=False) for row in rows]
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def _reject_json_constant(token: str) -> Any:
    raise EvalError(f"Non-standard JSON numeric constant rejected: {token!r}")


def read_jsonl(path: Path, label: str) -> list[dict[str, Any]]:
    if not path.exists() or not path.is_file():
        raise EvalError(f"{label} file not found: {path}")
    rows: list[dict[str, Any]] = []
    text = path.read_text(encoding="utf-8")
    for lineno, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line, parse_constant=_reject_json_constant)
        except json.JSONDecodeError as exc:
            raise EvalError(f"Invalid JSON in {label} ({path}:{lineno}): {exc}") from exc
        if not isinstance(obj, dict):
            raise EvalError(f"Expected JSON object in {label} ({path}:{lineno}), got {type(obj).__name__}")
        rows.append(obj)
    if not rows:
        raise EvalError(f"{label} file is empty: {path}")
    return rows


# ---------------------------------------------------------------------------
# Corpus & Config Loading / Verification
# ---------------------------------------------------------------------------


@dataclass
class LoadedCorpus:
    corpus_path: Path
    source_kind: str  # "json" | "sqlite"
    file_sha256: str
    corpus_version: str
    corpus_sha256: str
    articles: list[Article]
    article_by_id: dict[str, Article]
    passage_by_id: dict[str, Passage]
    passage_owner: dict[str, str]


def load_config(config_path: Path) -> tuple[dict[str, Any], str]:
    if not config_path.exists() or not config_path.is_file():
        raise EvalError(f"Config file not found: {config_path}")
    try:
        cfg = json.loads(config_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise EvalError(f"Invalid JSON in config {config_path}: {exc}") from exc
    if not isinstance(cfg, dict):
        raise EvalError("Config root must be a JSON object")
    for key in ("protocol_version", "corpus", "common", "evidence_policy", "abstention_policy", "methods", "timing", "scoring"):
        if key not in cfg:
            raise EvalError(f"Config missing required top-level key: {key!r}")
    return cfg, sha256_file(config_path)


def _articles_from_payload(payload: dict[str, Any]) -> list[Article]:
    raw_articles = payload.get("articles")
    if not isinstance(raw_articles, list) or not raw_articles:
        raise EvalError("Corpus payload must contain a non-empty 'articles' list")
    articles: list[Article] = []
    seen_aids: set[str] = set()
    seen_pids: set[str] = set()
    for a in raw_articles:
        if not isinstance(a, dict):
            raise EvalError("Each article entry in corpus must be a JSON object")
        aid = a.get("article_id")
        if not isinstance(aid, str) or not aid.strip():
            raise EvalError(f"Invalid article_id in corpus: {aid!r}")
        if aid in seen_aids:
            raise EvalError(f"Duplicate article_id in corpus: {aid!r}")
        seen_aids.add(aid)

        pub_date = a.get("publication_date")
        if pub_date is not None:
            validate_iso_date(pub_date, f"article[{aid}].publication_date")

        raw_passages = a.get("passages")
        if not isinstance(raw_passages, list) or not raw_passages:
            raise EvalError(f"Article {aid} has no passages")
        passages: list[Passage] = []
        for p in raw_passages:
            pid = p.get("passage_id")
            ordinal = p.get("ordinal")
            ptext = p.get("text")
            if not isinstance(pid, str) or not pid.strip():
                raise EvalError(f"Invalid passage_id in article {aid}: {pid!r}")
            if pid in seen_pids:
                raise EvalError(f"Duplicate passage_id in corpus: {pid!r}")
            seen_pids.add(pid)
            if not isinstance(ordinal, int) or isinstance(ordinal, bool) or ordinal < 1:
                raise EvalError(f"Invalid ordinal in passage {pid}: {ordinal!r}")
            if not isinstance(ptext, str) or not ptext.strip():
                raise EvalError(f"Empty passage text in {pid}")
            passages.append(
                Passage(
                    passage_id=pid,
                    ordinal=ordinal,
                    text=ptext,
                    normalized_text=str(p.get("normalized_text", "")),
                )
            )
        passages.sort(key=lambda x: x.ordinal)

        articles.append(
            Article(
                article_id=aid,
                title=str(a.get("title", "")),
                publication_date=pub_date,
                publication_date_raw=a.get("publication_date_raw"),
                date_source=str(a.get("date_source", "list" if pub_date else "missing")),
                source_url=a.get("source_url"),
                canonical_url=a.get("canonical_url") or a.get("source_url"),
                topic=str(a.get("topic", "")),
                topic_source=str(a.get("topic_source", "rule")),
                brief=str(a.get("brief", "")),
                keywords=list(a.get("keywords") or []),
                keyword_source=str(a.get("keyword_source", "rule")),
                passages=passages,
                body_version=int(a.get("body_version", 1)),
                content_hash=str(a.get("content_hash", "")),
                parser_version=str(a.get("parser_version", "")),
            )
        )
    return articles


def load_and_verify_corpus(corpus_path: Path, corpus_cfg: dict[str, Any] | None = None) -> LoadedCorpus:
    if not corpus_path.exists() or not corpus_path.is_file():
        raise EvalError(f"Corpus file not found: {corpus_path}")

    file_digest = sha256_file(corpus_path)
    suffix = corpus_path.suffix.lower()

    if suffix == ".json":
        source_kind = "json"
        if corpus_cfg and corpus_cfg.get("corpus_json_file_sha256"):
            expected_file_sha = corpus_cfg["corpus_json_file_sha256"]
            if file_digest != expected_file_sha:
                raise EvalError(
                    f"Corpus JSON file SHA-256 mismatch: expected {expected_file_sha}, got {file_digest}"
                )
        try:
            payload = json.loads(corpus_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise EvalError(f"Invalid JSON in corpus {corpus_path}: {exc}") from exc
        if not isinstance(payload, dict):
            raise EvalError("Corpus JSON root must be an object")
    elif suffix in {".db", ".sqlite", ".sqlite3"}:
        source_kind = "sqlite"
        store = CorpusStore(db_path=corpus_path)
        payload = store.export_corpus_payload()
    else:
        raise EvalError(f"Unsupported corpus file extension: {corpus_path.suffix!r} (expected .json or .db)")

    declared_version = str(payload.get("corpus_version", "")).strip()
    declared_sha = str(payload.get("corpus_sha256", "")).strip()
    articles = _articles_from_payload(payload)
    recomputed_sha = compute_corpus_sha256(articles)

    if declared_sha and declared_sha != recomputed_sha:
        raise EvalError(
            f"Corpus internal corpus_sha256 mismatch: declared {declared_sha}, recomputed {recomputed_sha}"
        )

    if corpus_cfg:
        exp_ver = corpus_cfg.get("corpus_version")
        if exp_ver and declared_version != exp_ver:
            raise EvalError(f"Corpus version mismatch: expected {exp_ver!r}, got {declared_version!r}")
        exp_sha = corpus_cfg.get("corpus_sha256")
        if exp_sha and recomputed_sha != exp_sha:
            raise EvalError(f"Corpus canonical SHA-256 mismatch: expected {exp_sha}, got {recomputed_sha}")
        exp_arts = corpus_cfg.get("expected_article_count")
        if exp_arts is not None and len(articles) != int(exp_arts):
            raise EvalError(f"Corpus article count mismatch: expected {exp_arts}, got {len(articles)}")
        exp_passages = corpus_cfg.get("expected_passage_count")
        total_passages = sum(len(a.passages) for a in articles)
        if exp_passages is not None and total_passages != int(exp_passages):
            raise EvalError(f"Corpus passage count mismatch: expected {exp_passages}, got {total_passages}")

    article_by_id = {a.article_id: a for a in articles}
    passage_by_id: dict[str, Passage] = {}
    passage_owner: dict[str, str] = {}
    for a in articles:
        for p in a.passages:
            passage_by_id[p.passage_id] = p
            passage_owner[p.passage_id] = a.article_id

    return LoadedCorpus(
        corpus_path=corpus_path,
        source_kind=source_kind,
        file_sha256=file_digest,
        corpus_version=declared_version,
        corpus_sha256=recomputed_sha,
        articles=articles,
        article_by_id=article_by_id,
        passage_by_id=passage_by_id,
        passage_owner=passage_owner,
    )


# ---------------------------------------------------------------------------
# Queries & Qrels Validation
# ---------------------------------------------------------------------------


@dataclass
class QueryItem:
    query_id: str
    query: str
    language: str
    topic: str | None
    date_from: str | None
    date_to: str | None


def load_and_validate_queries(queries_path: Path, cfg: dict[str, Any]) -> tuple[list[QueryItem], str]:
    rows = read_jsonl(queries_path, "queries.jsonl")
    valid_topics = set(cfg["common"]["valid_topics"])
    valid_languages = set(cfg["common"]["valid_languages"])

    seen_qids: set[str] = set()
    items: list[QueryItem] = []
    for idx, row in enumerate(rows, start=1):
        qid = row.get("query_id")
        if not isinstance(qid, str) or not qid.strip() or qid != qid.strip():
            raise EvalError(f"queries.jsonl line {idx}: invalid query_id {qid!r}")
        if qid in seen_qids:
            raise EvalError(f"queries.jsonl line {idx}: duplicate query_id {qid!r}")
        seen_qids.add(qid)

        qtext = row.get("query")
        if not isinstance(qtext, str) or not qtext.strip():
            raise EvalError(f"queries.jsonl ({qid}): query must be a non-empty string")

        lang = row.get("language")
        if not isinstance(lang, str) or lang not in valid_languages:
            raise EvalError(f"queries.jsonl ({qid}): invalid language {lang!r} (allowed: {sorted(valid_languages)})")

        filters = row.get("filters")
        if not isinstance(filters, dict):
            raise EvalError(f"queries.jsonl ({qid}): filters must be a JSON object")
        unknown_keys = set(filters.keys()) - ALLOWED_FILTER_KEYS
        if unknown_keys:
            raise EvalError(f"queries.jsonl ({qid}): unknown filter keys {sorted(unknown_keys)}")

        topic = filters.get("topic")
        if topic is not None:
            if not isinstance(topic, str) or topic not in valid_topics:
                raise EvalError(f"queries.jsonl ({qid}): unknown filter topic {topic!r}")

        date_from = validate_iso_date(filters.get("date_from"), f"queries[{qid}].filters.date_from")
        date_to = validate_iso_date(filters.get("date_to"), f"queries[{qid}].filters.date_to")
        if date_from is not None and date_to is not None and date_from > date_to:
            raise EvalError(
                f"queries.jsonl ({qid}): reversed date filter range ({date_from} > {date_to})"
            )

        items.append(
            QueryItem(
                query_id=qid,
                query=qtext,
                language=lang,
                topic=topic,
                date_from=date_from,
                date_to=date_to,
            )
        )

    items.sort(key=lambda x: x.query_id)
    return items, sha256_file(queries_path)


def load_and_validate_qrels(
    qrels_path: Path,
    *,
    expected_corpus_sha256: str,
    corpus: LoadedCorpus | None = None,
) -> tuple[dict[str, dict[str, Any]], str]:
    rows = read_jsonl(qrels_path, "qrels.jsonl")
    qrels: dict[str, dict[str, Any]] = {}
    for idx, row in enumerate(rows, start=1):
        qid = row.get("query_id")
        if not isinstance(qid, str) or not qid.strip():
            raise EvalError(f"qrels.jsonl line {idx}: invalid query_id {qid!r}")
        if qid in qrels:
            raise EvalError(f"qrels.jsonl line {idx}: duplicate query_id {qid!r}")

        csha = row.get("corpus_sha256")
        if csha != expected_corpus_sha256:
            raise EvalError(
                f"qrels.jsonl ({qid}): corpus_sha256 mismatch (expected {expected_corpus_sha256}, got {csha!r})"
            )

        gid = row.get("group_id")
        if not isinstance(gid, str) or not gid.strip():
            raise EvalError(f"qrels.jsonl ({qid}): group_id must be a non-empty string")

        stratum = row.get("stratum")
        if stratum not in VALID_STRATA:
            raise EvalError(f"qrels.jsonl ({qid}): invalid stratum {stratum!r}")

        answerable = row.get("answerable")
        requires_evidence = row.get("requires_evidence")
        if not isinstance(answerable, bool) or not isinstance(requires_evidence, bool):
            raise EvalError(f"qrels.jsonl ({qid}): answerable and requires_evidence must be booleans")

        articles = row.get("articles")
        facts = row.get("facts")
        acceptable_sets = row.get("acceptable_sets")
        if not isinstance(articles, list) or not isinstance(facts, list) or not isinstance(acceptable_sets, list):
            raise EvalError(f"qrels.jsonl ({qid}): articles, facts, acceptable_sets must be lists")

        if stratum == "unanswerable":
            if answerable:
                raise EvalError(f"qrels.jsonl ({qid}): unanswerable stratum must have answerable=false")
            if requires_evidence:
                raise EvalError(f"qrels.jsonl ({qid}): unanswerable stratum must have requires_evidence=false")
            if articles or facts or acceptable_sets:
                raise EvalError(
                    f"qrels.jsonl ({qid}): unanswerable query must have empty articles, facts, and acceptable_sets"
                )
        else:
            if not answerable:
                raise EvalError(f"qrels.jsonl ({qid}): non-unanswerable stratum {stratum!r} must have answerable=true")
            if not articles:
                raise EvalError(f"qrels.jsonl ({qid}): answerable query must list at least one relevant article")

        grade_map: dict[str, int] = {}
        for art_entry in articles:
            if not isinstance(art_entry, dict):
                raise EvalError(f"qrels.jsonl ({qid}): article entry must be an object")
            aid = art_entry.get("article_id")
            grade = art_entry.get("grade")
            if not isinstance(aid, str) or not aid.strip():
                raise EvalError(f"qrels.jsonl ({qid}): invalid article_id {aid!r}")
            if aid in grade_map:
                raise EvalError(f"qrels.jsonl ({qid}): duplicate article_id {aid!r} in qrels")
            if not isinstance(grade, int) or isinstance(grade, bool) or grade not in (1, 2):
                raise EvalError(f"qrels.jsonl ({qid}): grade for {aid} must be integer 1 or 2, got {grade!r}")
            if corpus is not None and aid not in corpus.article_by_id:
                raise EvalError(f"qrels.jsonl ({qid}): unknown article_id {aid!r} not in corpus")
            grade_map[aid] = grade

        fact_ids: set[str] = set()
        for fentry in facts:
            if not isinstance(fentry, dict):
                raise EvalError(f"qrels.jsonl ({qid}): fact entry must be an object")
            fid = fentry.get("fact_id")
            fdesc = fentry.get("description")
            if not isinstance(fid, str) or not fid.strip() or not isinstance(fdesc, str) or not fdesc.strip():
                raise EvalError(f"qrels.jsonl ({qid}): invalid fact entry {fentry!r}")
            if fid in fact_ids:
                raise EvalError(f"qrels.jsonl ({qid}): duplicate fact_id {fid!r}")
            fact_ids.add(fid)

        if answerable and requires_evidence:
            if not fact_ids:
                raise EvalError(f"qrels.jsonl ({qid}): requires_evidence=true must define non-empty facts")
            if not acceptable_sets:
                raise EvalError(f"qrels.jsonl ({qid}): requires_evidence=true must define non-empty acceptable_sets")

        for s_idx, aset in enumerate(acceptable_sets):
            if not isinstance(aset, list) or not aset:
                raise EvalError(f"qrels.jsonl ({qid}): acceptable_sets[{s_idx}] must be a non-empty list")
            covered_facts: set[str] = set()
            for item in aset:
                if not isinstance(item, dict):
                    raise EvalError(f"qrels.jsonl ({qid}): acceptable_sets[{s_idx}] item must be an object")
                aid = item.get("article_id")
                pid = item.get("passage_id")
                quote = item.get("quote")
                item_fids = item.get("fact_ids")
                if not isinstance(aid, str) or aid not in grade_map:
                    raise EvalError(
                        f"qrels.jsonl ({qid}): acceptable_sets[{s_idx}] article_id {aid!r} not in relevant articles"
                    )
                if not isinstance(pid, str) or not pid.strip():
                    raise EvalError(f"qrels.jsonl ({qid}): invalid passage_id {pid!r}")
                if not isinstance(quote, str) or not quote.strip():
                    raise EvalError(f"qrels.jsonl ({qid}): empty quote in acceptable_sets[{s_idx}]")
                if not isinstance(item_fids, list) or not item_fids:
                    raise EvalError(f"qrels.jsonl ({qid}): fact_ids must be non-empty list")
                for fid in item_fids:
                    if fid not in fact_ids:
                        raise EvalError(f"qrels.jsonl ({qid}): unknown fact_id {fid!r} in acceptable_sets[{s_idx}]")
                    covered_facts.add(fid)
                if corpus is not None:
                    owner = corpus.passage_owner.get(pid)
                    if owner is None:
                        raise EvalError(f"qrels.jsonl ({qid}): unknown passage_id {pid!r} not in corpus")
                    if owner != aid:
                        raise EvalError(
                            f"qrels.jsonl ({qid}): cross-article passage_id {pid!r} belongs to {owner!r}, not {aid!r}"
                        )
                    if quote not in corpus.passage_by_id[pid].text:
                        raise EvalError(
                            f"qrels.jsonl ({qid}): quote in acceptable_sets[{s_idx}] is not a verbatim substring of {pid}"
                        )
            if covered_facts != fact_ids:
                missing = sorted(fact_ids - covered_facts)
                raise EvalError(
                    f"qrels.jsonl ({qid}): acceptable_sets[{s_idx}] does not cover all facts (missing {missing})"
                )

        qrels[qid] = row

    return qrels, sha256_file(qrels_path)


# ---------------------------------------------------------------------------
# Retrieval Engines (E1 - E5)
# ---------------------------------------------------------------------------


class PureBM25Index:
    """Exact Lucene/BM25+ index: IDF = ln(1 + (N - df + 0.5)/(df + 0.5)), distinct query terms."""

    def __init__(self, tokenized_docs: list[list[str]], k1: float = 1.2, b: float = 0.75) -> None:
        self.k1 = float(k1)
        self.b = float(b)
        self.n_docs = len(tokenized_docs)
        self.tf: list[Counter[str]] = []
        self.df: dict[str, int] = {}
        self.lengths: list[int] = []
        for toks in tokenized_docs:
            c = Counter(toks)
            self.tf.append(c)
            self.lengths.append(len(toks))
            for term in c:
                self.df[term] = self.df.get(term, 0) + 1
        self.avg_len = sum(self.lengths) / max(1, self.n_docs)
        self._idf_cache: dict[str, float] = {
            term: math.log(1.0 + (self.n_docs - df + 0.5) / (df + 0.5))
            for term, df in self.df.items()
        }

    def score_doc(self, doc_idx: int, distinct_terms: list[str]) -> float:
        if not distinct_terms or self.n_docs == 0:
            return 0.0
        doc_tf = self.tf[doc_idx]
        doc_len = self.lengths[doc_idx]
        denom_base = self.k1 * (1.0 - self.b + self.b * (doc_len / max(1e-9, self.avg_len)))
        score = 0.0
        for term in distinct_terms:
            f = doc_tf.get(term, 0)
            if f <= 0:
                continue
            idf = self._idf_cache[term]
            score += idf * (f * (self.k1 + 1.0)) / (f + denom_base)
        return ensure_finite(score, "bm25_score")


class LocalE5Encoder:
    """Strictly offline HuggingFace AutoModel encoder for multilingual-e5-small."""

    def __init__(
        self,
        model_dir: Path,
        *,
        max_length: int = 512,
        device: str = "cpu",
        expected_file_sha256: dict[str, str] | None = None,
    ) -> None:
        self.model_dir = model_dir.expanduser().resolve()
        self.max_length = int(max_length)
        self.device = device
        self.file_sha256: dict[str, str] = {}

        if not self.model_dir.exists() or not self.model_dir.is_dir():
            raise EvalError(
                f"Offline model directory not found: {self.model_dir}. "
                "Run `python benchmarks/run_eval.py prepare-model --config benchmarks/config.v1.json` first "
                "or specify `--model-dir` / `SCUT_EVAL_MODEL_DIR`."
            )

        required_files = ["config.json", "tokenizer.json", "tokenizer_config.json"]
        weight_candidates = ["model.safetensors", "pytorch_model.bin"]
        for fname in required_files:
            if not (self.model_dir / fname).is_file():
                raise EvalError(f"Offline model directory {self.model_dir} missing required file: {fname}")
        if not any((self.model_dir / w).is_file() for w in weight_candidates):
            raise EvalError(
                f"Offline model directory {self.model_dir} missing model weights ({' or '.join(weight_candidates)})"
            )

        # Compute & verify SHA-256 of present model artifacts
        tracked = [
            "config.json",
            "model.safetensors",
            "pytorch_model.bin",
            "tokenizer.json",
            "tokenizer_config.json",
            "sentencepiece.bpe.model",
            "special_tokens_map.json",
        ]
        for fname in tracked:
            fpath = self.model_dir / fname
            if fpath.is_file():
                self.file_sha256[fname] = sha256_file(fpath)

        if expected_file_sha256:
            for fname, exp_sha in expected_file_sha256.items():
                if fname not in self.file_sha256:
                    raise EvalError(f"Offline model directory missing verified file {fname!r}")
                if self.file_sha256[fname] != exp_sha:
                    raise EvalError(
                        f"Offline model file SHA-256 mismatch for {fname!r}: "
                        f"expected {exp_sha}, got {self.file_sha256[fname]}"
                    )

        # Enforce strictly offline environment before importing transformers
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
        os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

        try:
            import torch
            from transformers import AutoModel, AutoTokenizer
        except ImportError as exc:
            raise EvalError(
                "PyTorch / transformers are required for E4/E5. "
                "Install with `pip install -r requirements-bench.txt`."
            ) from exc

        self._torch = torch
        self.torch_num_threads = int(torch.get_num_threads())
        self.tokenizer = AutoTokenizer.from_pretrained(str(self.model_dir), local_files_only=True)
        self.tokenizer.truncation_side = "right"
        self.model = AutoModel.from_pretrained(str(self.model_dir), local_files_only=True)
        self.model.eval()
        self.model.to(self.device, dtype=torch.float32)
        self.embedding_dim = int(self.model.config.hidden_size)

    def count_truncated(self, texts: list[str]) -> int:
        count = 0
        for txt in texts:
            ids = self.tokenizer.encode(txt, truncation=False)
            if len(ids) > self.max_length:
                count += 1
        return count

    def encode(self, texts: list[str], batch_size: int = 32) -> np.ndarray:
        torch = self._torch
        chunks: list[np.ndarray] = []
        for start in range(0, len(texts), batch_size):
            batch = texts[start : start + batch_size]
            encoded = self.tokenizer(
                batch,
                padding=True,
                truncation=True,
                max_length=self.max_length,
                return_tensors="pt",
            )
            encoded = {k: v.to(self.device) for k, v in encoded.items()}
            with torch.inference_mode():
                outputs = self.model(**encoded)
                hidden = outputs.last_hidden_state.to(torch.float32)
                mask = encoded["attention_mask"].unsqueeze(-1).to(torch.float32)
                summed = (hidden * mask).sum(dim=1)
                denom = mask.sum(dim=1).clamp(min=1e-9)
                pooled = summed / denom
                normed = torch.nn.functional.normalize(pooled, p=2, dim=1)
            arr = normed.cpu().numpy().astype(np.float32, copy=False)
            if not np.all(np.isfinite(arr)):
                raise EvalError("Non-finite values produced by E4 embedding encoder")
            chunks.append(arr)
        if not chunks:
            return np.zeros((0, self.embedding_dim), dtype=np.float32)
        return np.vstack(chunks)


def resolve_model_dir(cli_model_dir: str | None, cfg: dict[str, Any]) -> Path:
    if cli_model_dir:
        return Path(cli_model_dir).expanduser().resolve()
    env_dir = os.getenv("SCUT_EVAL_MODEL_DIR", "").strip()
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    default_dir = cfg["methods"]["E4"].get("default_local_model_dir")
    if default_dir:
        return Path(default_dir).expanduser().resolve()
    rev = cfg["methods"]["E4"]["model_revision"][:12]
    return (Path.home() / ".cache" / "scut_insight" / "models" / f"multilingual-e5-small-{rev}").resolve()


class BenchmarkEngine:
    """Pre-indexed E1-E5 evaluation engine over a verified frozen corpus."""

    def __init__(
        self,
        corpus: LoadedCorpus,
        cfg: dict[str, Any],
        *,
        methods: list[str],
        model_dir: Path | None = None,
        encoder_override: Any | None = None,
    ) -> None:
        self.corpus = corpus
        self.cfg = cfg
        self.methods = methods
        self.top_k = int(cfg["common"]["top_k"])
        self.sentence_end_regex = cfg["evidence_policy"].get("sentence_end_regex", DEFAULT_SENTENCE_END_REGEX)
        self.abstention_mode = cfg["abstention_policy"]["mode"]
        if self.abstention_mode != "empty_only":
            raise EvalError(f"Unsupported abstention policy mode: {self.abstention_mode!r}")

        self.articles = corpus.articles
        self.article_texts = ["\n\n".join(p.text for p in a.passages) for a in self.articles]
        self.all_passages: list[Passage] = []
        self.article_passage_indices: list[list[int]] = []
        for a in self.articles:
            idxs: list[int] = []
            for p in a.passages:
                idxs.append(len(self.all_passages))
                self.all_passages.append(p)
            self.article_passage_indices.append(idxs)

        self.index_build_ms: dict[str, float] = {}
        self.truncated_passage_count: int | None = None
        self.encoder_meta: dict[str, Any] = {}

        # E1: Article TF-IDF (pre-built over all articles)
        t0 = time.perf_counter()
        e1_cfg = cfg["methods"]["E1"]
        self.tfidf_vectorizer = TfidfVectorizer(
            tokenizer=tokenize,
            preprocessor=None,
            token_pattern=None,
            lowercase=False,
            ngram_range=tuple(e1_cfg["ngram_range"]),
            min_df=int(e1_cfg["min_df"]),
            smooth_idf=bool(e1_cfg["smooth_idf"]),
            sublinear_tf=bool(e1_cfg["sublinear_tf"]),
            norm=str(e1_cfg["norm"]),
        )
        self.tfidf_matrix = self.tfidf_vectorizer.fit_transform(self.article_texts)
        self.index_build_ms["E1"] = (time.perf_counter() - t0) * 1000.0

        # E2: Article BM25 (pre-built over all articles)
        t0 = time.perf_counter()
        e2_cfg = cfg["methods"]["E2"]
        article_tokens = [tokenize(txt) for txt in self.article_texts]
        self.article_bm25 = PureBM25Index(
            article_tokens, k1=float(e2_cfg["k1"]), b=float(e2_cfg["b"])
        )
        self.index_build_ms["E2"] = (time.perf_counter() - t0) * 1000.0

        # E3: Passage BM25 (pre-built over all passages; also used by E1/E2 evidence & E5)
        t0 = time.perf_counter()
        e3_cfg = cfg["methods"]["E3"]
        passage_tokens = [tokenize(p.text) for p in self.all_passages]
        self.passage_bm25 = PureBM25Index(
            passage_tokens, k1=float(e3_cfg["k1"]), b=float(e3_cfg["b"])
        )
        self.index_build_ms["E3"] = (time.perf_counter() - t0) * 1000.0

        # E4: Offline Multilingual Embedding (only if E4 or E5 requested)
        self.encoder: Any | None = None
        self.passage_embeddings: np.ndarray | None = None
        if "E4" in methods or "E5" in methods:
            e4_cfg = cfg["methods"]["E4"]
            t_load0 = time.perf_counter()
            if encoder_override is not None:
                self.encoder = encoder_override
            else:
                resolved = model_dir if model_dir is not None else resolve_model_dir(None, cfg)
                self.encoder = LocalE5Encoder(
                    resolved,
                    max_length=int(e4_cfg["max_length"]),
                    device=str(e4_cfg.get("device", "cpu")),
                    expected_file_sha256=e4_cfg.get("expected_file_sha256"),
                )
            t_load1 = time.perf_counter()

            passage_prefix = str(e4_cfg["passage_prefix"])
            prefixed_passages = [f"{passage_prefix}{p.text}" for p in self.all_passages]
            self.truncated_passage_count = int(self.encoder.count_truncated(prefixed_passages))
            self.passage_embeddings = self.encoder.encode(prefixed_passages)
            t_enc1 = time.perf_counter()

            self.index_build_ms["E4_model_load"] = (t_load1 - t_load0) * 1000.0
            self.index_build_ms["E4_passage_encode"] = (t_enc1 - t_load1) * 1000.0
            self.index_build_ms["E4_total"] = (t_enc1 - t_load0) * 1000.0
            self.encoder_meta = {
                "model_id": e4_cfg["model_id"],
                "model_revision": e4_cfg["model_revision"],
                "local_model_dir": str(getattr(self.encoder, "model_dir", "custom_override")),
                "device": str(getattr(self.encoder, "device", "cpu")),
                "embedding_dim": int(getattr(self.encoder, "embedding_dim", self.passage_embeddings.shape[1])),
                "max_length": int(e4_cfg["max_length"]),
                "truncated_passage_count": self.truncated_passage_count,
                "torch_num_threads": getattr(self.encoder, "torch_num_threads", None),
                "model_file_sha256": getattr(self.encoder, "file_sha256", {}),
            }

        self.index_build_ms["E5"] = 0.0

    def _filter_eligible(self, q: QueryItem) -> list[int]:
        eligible: list[int] = []
        for idx, art in enumerate(self.articles):
            if q.topic is not None and art.topic != q.topic:
                continue
            if q.date_from is not None:
                if not art.publication_date or art.publication_date < q.date_from:
                    continue
            if q.date_to is not None:
                if not art.publication_date or art.publication_date > q.date_to:
                    continue
            eligible.append(idx)
        return eligible

    def _format_evidence(self, passage: Passage | None) -> list[dict[str, str]]:
        if passage is None:
            return []
        quote = extract_first_sentence(passage.text, self.sentence_end_regex)
        if quote not in passage.text:
            raise EvalError(f"Extracted evidence quote is not a verbatim substring of {passage.passage_id}")
        return [{"passage_id": passage.passage_id, "quote": quote}]

    def _e3_passages_for_article(self, art_idx: int, distinct_terms: list[str]) -> list[tuple[float, int, Passage]]:
        """Positive-scoring E3 passages for one article, sorted by (-score, ordinal)."""
        if not distinct_terms:
            return []
        scored: list[tuple[float, int, Passage]] = []
        for pidx in self.article_passage_indices[art_idx]:
            sc = self.passage_bm25.score_doc(pidx, distinct_terms)
            if sc > 0.0:
                p = self.all_passages[pidx]
                scored.append((sc, p.ordinal, p))
        scored.sort(key=lambda x: (-x[0], x[1]))
        return scored

    def _run_e1(self, q: QueryItem) -> list[dict[str, Any]]:
        eligible = self._filter_eligible(q)
        if not eligible:
            return []
        q_tokens = tokenize(q.query)
        if not q_tokens:
            return []
        q_vec = self.tfidf_vectorizer.transform([q.query])
        if q_vec.nnz == 0:
            return []
        sims = linear_kernel(q_vec, self.tfidf_matrix[eligible]).ravel()
        candidates: list[tuple[float, str, int]] = []
        for local_i, art_idx in enumerate(eligible):
            sc = ensure_finite(float(sims[local_i]), "E1_tfidf")
            if sc > 0.0:
                candidates.append((sc, self.articles[art_idx].article_id, art_idx))
        candidates.sort(key=lambda x: (-x[0], x[1]))

        distinct_terms = list(dict.fromkeys(q_tokens))
        results: list[dict[str, Any]] = []
        for rank, (sc, aid, art_idx) in enumerate(candidates[: self.top_k], start=1):
            e3_passages = self._e3_passages_for_article(art_idx, distinct_terms)
            top_p = e3_passages[0][2] if e3_passages else None
            results.append(
                {
                    "rank": rank,
                    "article_id": aid,
                    "score": sc,
                    "shown_evidence": self._format_evidence(top_p),
                    "components": {"article_tfidf": sc},
                }
            )
        return results

    def _run_e2(self, q: QueryItem) -> list[dict[str, Any]]:
        eligible = self._filter_eligible(q)
        if not eligible:
            return []
        distinct_terms = list(dict.fromkeys(tokenize(q.query)))
        if not distinct_terms:
            return []
        candidates: list[tuple[float, str, int]] = []
        for art_idx in eligible:
            sc = self.article_bm25.score_doc(art_idx, distinct_terms)
            if sc > 0.0:
                candidates.append((sc, self.articles[art_idx].article_id, art_idx))
        candidates.sort(key=lambda x: (-x[0], x[1]))

        results: list[dict[str, Any]] = []
        for rank, (sc, aid, art_idx) in enumerate(candidates[: self.top_k], start=1):
            e3_passages = self._e3_passages_for_article(art_idx, distinct_terms)
            top_p = e3_passages[0][2] if e3_passages else None
            results.append(
                {
                    "rank": rank,
                    "article_id": aid,
                    "score": sc,
                    "shown_evidence": self._format_evidence(top_p),
                    "components": {"article_bm25": sc},
                }
            )
        return results

    def _compute_e3_full(
        self, q: QueryItem, eligible: list[int]
    ) -> tuple[list[tuple[float, str, int]], dict[int, list[tuple[float, int, Passage]]]]:
        distinct_terms = list(dict.fromkeys(tokenize(q.query)))
        if not distinct_terms or not eligible:
            return [], {}
        article_ranked: list[tuple[float, str, int]] = []
        per_article_passages: dict[int, list[tuple[float, int, Passage]]] = {}
        for art_idx in eligible:
            p_scored = self._e3_passages_for_article(art_idx, distinct_terms)
            if p_scored:
                per_article_passages[art_idx] = p_scored
                article_ranked.append((p_scored[0][0], self.articles[art_idx].article_id, art_idx))
        article_ranked.sort(key=lambda x: (-x[0], x[1]))
        return article_ranked, per_article_passages

    def _run_e3(self, q: QueryItem) -> list[dict[str, Any]]:
        eligible = self._filter_eligible(q)
        article_ranked, per_article_passages = self._compute_e3_full(q, eligible)
        results: list[dict[str, Any]] = []
        for rank, (sc, aid, art_idx) in enumerate(article_ranked[: self.top_k], start=1):
            top_p = per_article_passages[art_idx][0][2]
            results.append(
                {
                    "rank": rank,
                    "article_id": aid,
                    "score": sc,
                    "shown_evidence": self._format_evidence(top_p),
                    "components": {"passage_bm25": sc},
                }
            )
        return results

    def _compute_e4_full(
        self, q: QueryItem, eligible: list[int]
    ) -> tuple[list[tuple[float, str, int]], dict[int, list[tuple[float, int, Passage]]]]:
        if not eligible:
            return [], {}
        assert self.encoder is not None and self.passage_embeddings is not None
        query_prefix = str(self.cfg["methods"]["E4"]["query_prefix"])
        q_emb = self.encoder.encode([f"{query_prefix}{q.query}"], batch_size=1)[0]
        # Exact float32 dot product over L2-normalized vectors
        all_sims = self.passage_embeddings @ q_emb

        article_ranked: list[tuple[float, str, int]] = []
        per_article_passages: dict[int, list[tuple[float, int, Passage]]] = {}
        for art_idx in eligible:
            p_scored: list[tuple[float, int, Passage]] = []
            for pidx in self.article_passage_indices[art_idx]:
                sc = ensure_finite(float(all_sims[pidx]), "E4_cosine")
                p = self.all_passages[pidx]
                p_scored.append((sc, p.ordinal, p))
            p_scored.sort(key=lambda x: (-x[0], x[1]))
            per_article_passages[art_idx] = p_scored
            article_ranked.append((p_scored[0][0], self.articles[art_idx].article_id, art_idx))
        article_ranked.sort(key=lambda x: (-x[0], x[1]))
        return article_ranked, per_article_passages

    def _run_e4(self, q: QueryItem) -> list[dict[str, Any]]:
        eligible = self._filter_eligible(q)
        article_ranked, per_article_passages = self._compute_e4_full(q, eligible)
        results: list[dict[str, Any]] = []
        for rank, (sc, aid, art_idx) in enumerate(article_ranked[: self.top_k], start=1):
            top_p = per_article_passages[art_idx][0][2]
            results.append(
                {
                    "rank": rank,
                    "article_id": aid,
                    "score": sc,
                    "shown_evidence": self._format_evidence(top_p),
                    "components": {"passage_cosine": sc},
                }
            )
        return results

    def _run_e5(self, q: QueryItem) -> list[dict[str, Any]]:
        # Online computation runs BOTH E3 and E4 fresh (no query/embedding cache)
        eligible = self._filter_eligible(q)
        if not eligible:
            return []
        e5_cfg = self.cfg["methods"]["E5"]
        rrf_k = float(e5_cfg["rrf_k"])
        w3 = float(e5_cfg["weights"]["E3"])
        w4 = float(e5_cfg["weights"]["E4"])
        p_rrf_k = float(e5_cfg.get("passage_rrf_k", rrf_k))
        pw3 = float(e5_cfg.get("passage_weights", e5_cfg["weights"])["E3"])
        pw4 = float(e5_cfg.get("passage_weights", e5_cfg["weights"])["E4"])

        e3_ranked, e3_passages = self._compute_e3_full(q, eligible)
        e4_ranked, e4_passages = self._compute_e4_full(q, eligible)

        e3_info: dict[int, tuple[int, float]] = {
            art_idx: (rank, sc) for rank, (sc, _aid, art_idx) in enumerate(e3_ranked, start=1)
        }
        e4_info: dict[int, tuple[int, float]] = {
            art_idx: (rank, sc) for rank, (sc, _aid, art_idx) in enumerate(e4_ranked, start=1)
        }

        union_art_idxs = set(e3_info.keys()) | set(e4_info.keys())
        fused_articles: list[tuple[float, str, int, int | None, int | None, float | None, float | None]] = []
        for art_idx in union_art_idxs:
            r3, s3 = e3_info.get(art_idx, (None, None))
            r4, s4 = e4_info.get(art_idx, (None, None))
            rrf = (w3 / (rrf_k + r3) if r3 is not None else 0.0) + (
                w4 / (rrf_k + r4) if r4 is not None else 0.0
            )
            rrf = ensure_finite(rrf, "E5_rrf")
            fused_articles.append((rrf, self.articles[art_idx].article_id, art_idx, r3, r4, s3, s4))
        fused_articles.sort(key=lambda x: (-x[0], x[1]))

        results: list[dict[str, Any]] = []
        for rank, (rrf, aid, art_idx, r3, r4, s3, s4) in enumerate(fused_articles[: self.top_k], start=1):
            p3_list = e3_passages.get(art_idx, [])
            p4_list = e4_passages.get(art_idx, [])
            top_p: Passage | None = None
            if p3_list and p4_list:
                p3_rank = {p.passage_id: pr for pr, (_sc, _ord, p) in enumerate(p3_list, start=1)}
                p4_rank = {p.passage_id: pr for pr, (_sc, _ord, p) in enumerate(p4_list, start=1)}
                p_by_id = {p.passage_id: p for _sc, _ord, p in p3_list}
                for _sc, _ord, p in p4_list:
                    p_by_id[p.passage_id] = p
                fused_p: list[tuple[float, int, Passage]] = []
                for pid, p in p_by_id.items():
                    pr3 = p3_rank.get(pid)
                    pr4 = p4_rank.get(pid)
                    prrf = (pw3 / (p_rrf_k + pr3) if pr3 is not None else 0.0) + (
                        pw4 / (p_rrf_k + pr4) if pr4 is not None else 0.0
                    )
                    fused_p.append((ensure_finite(prrf, "E5_passage_rrf"), p.ordinal, p))
                fused_p.sort(key=lambda x: (-x[0], x[1]))
                top_p = fused_p[0][2]
            elif p3_list:
                top_p = p3_list[0][2]
            elif p4_list:
                top_p = p4_list[0][2]

            results.append(
                {
                    "rank": rank,
                    "article_id": aid,
                    "score": rrf,
                    "shown_evidence": self._format_evidence(top_p),
                    "components": {
                        "rrf_score": rrf,
                        "e3_rank": r3,
                        "e4_rank": r4,
                        "e3_score": s3,
                        "e4_score": s4,
                    },
                }
            )
        return results

    def run_method(self, method: str, q: QueryItem) -> list[dict[str, Any]]:
        if method == "E1":
            return self._run_e1(q)
        if method == "E2":
            return self._run_e2(q)
        if method == "E3":
            return self._run_e3(q)
        if method == "E4":
            return self._run_e4(q)
        if method == "E5":
            return self._run_e5(q)
        raise EvalError(f"Unknown method: {method!r}")


# ---------------------------------------------------------------------------
# Subcommand: prepare-model
# ---------------------------------------------------------------------------


def cmd_prepare_model(args: argparse.Namespace) -> int:
    cfg, _cfg_sha = load_config(Path(args.config))
    e4_cfg = cfg["methods"]["E4"]
    model_id = str(e4_cfg["model_id"])
    revision = str(e4_cfg["model_revision"])
    target_dir = resolve_model_dir(args.model_dir, cfg)
    target_dir.mkdir(parents=True, exist_ok=True)

    try:
        from huggingface_hub import snapshot_download
    except ImportError as exc:
        raise EvalError("huggingface-hub is required for prepare-model. Install requirements-bench.txt.") from exc

    t0 = time.perf_counter()
    snapshot_download(
        repo_id=model_id,
        revision=revision,
        local_dir=str(target_dir),
        ignore_patterns=["*.onnx", "*.onnx_data", "*.msgpack", "*.h5", "openvino/*", "pytorch_model.bin"],
    )
    elapsed_s = time.perf_counter() - t0

    # Verify offline loading and expected SHA-256 digests
    enc = LocalE5Encoder(
        target_dir,
        max_length=int(e4_cfg["max_length"]),
        device="cpu",
        expected_file_sha256=e4_cfg.get("expected_file_sha256"),
    )
    print(
        json.dumps(
            {
                "status": "ok",
                "model_id": model_id,
                "model_revision": revision,
                "local_model_dir": str(target_dir),
                "elapsed_s": round(elapsed_s, 3),
                "verified_file_sha256": enc.file_sha256,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


# ---------------------------------------------------------------------------
# Subcommand: rank
# ---------------------------------------------------------------------------


def parse_methods_arg(methods_arg: str | None, cfg: dict[str, Any]) -> list[str]:
    allowed = list(cfg["methods"]["order"])
    if not methods_arg:
        return allowed
    requested = [m.strip() for m in methods_arg.split(",") if m.strip()]
    if not requested:
        raise EvalError("--methods cannot be empty")
    seen: set[str] = set()
    ordered: list[str] = []
    for m in requested:
        if m not in allowed:
            raise EvalError(f"Unknown method {m!r} (allowed: {allowed})")
        if m not in seen:
            seen.add(m)
            ordered.append(m)
    # Always maintain canonical E1->E5 order
    return [m for m in allowed if m in seen]


def execute_rank(
    *,
    corpus_path: Path,
    queries_path: Path,
    config_path: Path,
    out_dir: Path,
    model_dir: Path | None = None,
    run_id: str | None = None,
    methods_arg: str | None = None,
    encoder_override: Any | None = None,
) -> dict[str, Any]:
    t_cold0 = time.perf_counter()
    cfg, config_sha = load_config(config_path)
    methods = parse_methods_arg(methods_arg, cfg)

    t_corpus0 = time.perf_counter()
    corpus = load_and_verify_corpus(corpus_path, cfg.get("corpus"))
    corpus_load_ms = (time.perf_counter() - t_corpus0) * 1000.0

    queries, queries_sha = load_and_validate_queries(queries_path, cfg)

    engine = BenchmarkEngine(
        corpus,
        cfg,
        methods=methods,
        model_dir=model_dir,
        encoder_override=encoder_override,
    )

    warmup_rounds = int(cfg["timing"]["warmup_rounds"])
    timed_repeats = int(cfg["timing"]["timed_repeats"])
    if warmup_rounds < 0 or timed_repeats < 1:
        raise EvalError(f"Invalid timing config: warmup_rounds={warmup_rounds}, timed_repeats={timed_repeats}")

    # Warmup passes (serial, results discarded)
    t_warm0 = time.perf_counter()
    for _ in range(warmup_rounds):
        for q in queries:
            for method in methods:
                engine.run_method(method, q)
    warmup_ms = (time.perf_counter() - t_warm0) * 1000.0

    resolved_run_id = run_id or f"run-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{uuid.uuid4().hex[:8]}"

    # Timed passes (serial, sorted by query_id then E1->E5)
    prediction_rows: list[dict[str, Any]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for q in queries:
        for method in methods:
            key = (q.query_id, method)
            if key in seen_pairs:
                raise EvalError(f"Duplicate prediction key {key}")
            seen_pairs.add(key)

            timings: list[float] = []
            results: list[dict[str, Any]] = []
            for _rep in range(timed_repeats):
                t0 = time.perf_counter()
                results = engine.run_method(method, q)
                elapsed_ms = ensure_finite((time.perf_counter() - t0) * 1000.0, "timing_ms")
                timings.append(elapsed_ms)

            # Validate prediction integrity before emitting
            seen_aids: set[str] = set()
            for idx, r in enumerate(results, start=1):
                if r["rank"] != idx:
                    raise EvalError(f"Non-consecutive rank in {q.query_id}/{method}")
                aid = r["article_id"]
                if aid in seen_aids:
                    raise EvalError(f"Duplicate article_id {aid} in {q.query_id}/{method}")
                seen_aids.add(aid)
                ensure_finite(r["score"], f"{q.query_id}/{method}/score")
                for ev in r["shown_evidence"]:
                    pid = ev["passage_id"]
                    quote = ev["quote"]
                    if corpus.passage_owner.get(pid) != aid:
                        raise EvalError(f"Cross-article passage {pid} in {aid}")
                    if quote not in corpus.passage_by_id[pid].text:
                        raise EvalError(f"Non-verbatim quote in {pid}")

            status = "empty" if len(results) == 0 else "ranked"
            abstained = len(results) == 0
            prediction_rows.append(
                {
                    "run_id": resolved_run_id,
                    "query_id": q.query_id,
                    "method": method,
                    "corpus_sha256": corpus.corpus_sha256,
                    "status": status,
                    "abstained": abstained,
                    "results": results,
                    "timing_ms": timings,
                }
            )

    full_mode = methods == list(ALL_METHODS)
    if full_mode and len(prediction_rows) != 5 * len(queries):
        raise EvalError(f"Incomplete full run: expected {5 * len(queries)} rows, got {len(prediction_rows)}")

    total_wall_ms = (time.perf_counter() - t_cold0) * 1000.0

    # Atomic staging write
    out_dir = out_dir.resolve()
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    staging_dir = out_dir.parent / f".{out_dir.name}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}"
    staging_dir.mkdir(parents=True, exist_ok=False)
    try:
        pred_path = staging_dir / "predictions.jsonl"
        write_jsonl(pred_path, prediction_rows)
        pred_sha = sha256_file(pred_path)

        try:
            rel_corpus = str(corpus_path.resolve().relative_to(PROJECT_ROOT))
        except ValueError:
            rel_corpus = str(corpus_path.resolve())

        metadata: dict[str, Any] = {
            "protocol_version": cfg["protocol_version"],
            "config_version": cfg.get("config_version", "v1"),
            "run_id": resolved_run_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "script_commit": get_git_commit(),
            "script_git_dirty": get_git_dirty(),
            "data_baseline_commit": cfg["corpus"].get("data_baseline_commit"),
            "corpus_path": rel_corpus,
            "corpus_source_kind": corpus.source_kind,
            "corpus_version": corpus.corpus_version,
            "parser_version": cfg["corpus"].get("parser_version"),
            "corpus_sha256": corpus.corpus_sha256,
            "corpus_file_sha256": corpus.file_sha256,
            "article_count": len(corpus.articles),
            "passage_count": len(engine.all_passages),
            "queries_path": str(queries_path),
            "queries_sha256": queries_sha,
            "query_count": len(queries),
            "query_languages": {q.query_id: q.language for q in queries},
            "config_path": str(config_path),
            "config_sha256": config_sha,
            "config_snapshot": cfg,
            "tokenizer": {
                "id": cfg["common"]["tokenizer_id"],
                "source_sha256": sha256_text(inspect.getsource(tokenize)),
            },
            "methods_run": methods,
            "full_mode": full_mode,
            "predictions_sha256": pred_sha,
            "prediction_row_count": len(prediction_rows),
            "encoder": engine.encoder_meta,
            "environment": {
                "platform": platform.platform(),
                "machine": platform.machine(),
                "processor": platform.processor(),
                "cpu_count": os.cpu_count(),
                "packages": get_package_versions(),
            },
            "cold_start_ms": {
                "corpus_load_ms": corpus_load_ms,
                "index_build_ms": engine.index_build_ms,
                "warmup_ms": warmup_ms,
                "total_wall_ms": total_wall_ms,
            },
        }
        write_json(staging_dir / "metadata.json", metadata)
        atomic_publish_dir(staging_dir, out_dir)
    except Exception:
        shutil.rmtree(staging_dir, ignore_errors=True)
        raise

    return metadata


def cmd_rank(args: argparse.Namespace) -> int:
    metadata = execute_rank(
        corpus_path=Path(args.corpus),
        queries_path=Path(args.queries),
        config_path=Path(args.config),
        out_dir=Path(args.out),
        model_dir=Path(args.model_dir) if args.model_dir else None,
        run_id=args.run_id,
        methods_arg=args.methods,
    )
    print(
        json.dumps(
            {
                "status": "ok",
                "run_id": metadata["run_id"],
                "out": str(Path(args.out).resolve()),
                "query_count": metadata["query_count"],
                "prediction_row_count": metadata["prediction_row_count"],
                "corpus_sha256": metadata["corpus_sha256"],
                "predictions_sha256": metadata["predictions_sha256"],
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


# ---------------------------------------------------------------------------
# Subcommand: score
# ---------------------------------------------------------------------------


def _validate_prediction_rows(
    pred_rows: list[dict[str, Any]],
    *,
    qrels: dict[str, dict[str, Any]],
    expected_corpus_sha256: str,
    corpus: LoadedCorpus | None,
    require_full_5_methods: bool = True,
) -> tuple[dict[tuple[str, str], dict[str, Any]], str, list[str]]:
    by_key: dict[tuple[str, str], dict[str, Any]] = {}
    run_ids: set[str] = set()
    methods_seen: set[str] = set()

    for idx, row in enumerate(pred_rows, start=1):
        run_id = row.get("run_id")
        qid = row.get("query_id")
        method = row.get("method")
        csha = row.get("corpus_sha256")
        status = row.get("status")
        abstained = row.get("abstained")
        results = row.get("results")
        timing_ms = row.get("timing_ms")

        if not isinstance(run_id, str) or not run_id.strip():
            raise EvalError(f"predictions.jsonl line {idx}: invalid run_id {run_id!r}")
        run_ids.add(run_id)
        if not isinstance(qid, str) or not qid.strip():
            raise EvalError(f"predictions.jsonl line {idx}: invalid query_id {qid!r}")
        if method not in ALL_METHODS:
            raise EvalError(f"predictions.jsonl line {idx}: unknown method {method!r}")
        methods_seen.add(method)
        if csha != expected_corpus_sha256:
            raise EvalError(
                f"predictions.jsonl ({qid}/{method}): corpus_sha256 mismatch "
                f"(expected {expected_corpus_sha256}, got {csha!r})"
            )
        if status not in ("ranked", "empty"):
            raise EvalError(f"predictions.jsonl ({qid}/{method}): invalid status {status!r}")
        if not isinstance(abstained, bool):
            raise EvalError(f"predictions.jsonl ({qid}/{method}): abstained must be bool")
        if not isinstance(results, list):
            raise EvalError(f"predictions.jsonl ({qid}/{method}): results must be list")
        if len(results) == 0:
            if status != "empty" or not abstained:
                raise EvalError(f"predictions.jsonl ({qid}/{method}): empty results require status='empty' and abstained=true")
        else:
            if status != "ranked":
                raise EvalError(f"predictions.jsonl ({qid}/{method}): non-empty results require status='ranked'")

        if not isinstance(timing_ms, list) or not timing_ms:
            raise EvalError(f"predictions.jsonl ({qid}/{method}): timing_ms must be a non-empty list")
        for t in timing_ms:
            if not isinstance(t, (int, float)) or isinstance(t, bool):
                raise EvalError(f"predictions.jsonl ({qid}/{method}): invalid timing value {t!r}")
            tval = ensure_finite(float(t), f"{qid}/{method}/timing_ms")
            if tval < 0.0:
                raise EvalError(f"predictions.jsonl ({qid}/{method}): negative timing_ms {tval}")

        key = (qid, method)
        if key in by_key:
            raise EvalError(f"predictions.jsonl line {idx}: duplicate (query_id, method) key {key}")

        seen_aids: set[str] = set()
        for r_idx, r in enumerate(results, start=1):
            if not isinstance(r, dict):
                raise EvalError(f"predictions.jsonl ({qid}/{method}): result must be object")
            if r.get("rank") != r_idx:
                raise EvalError(
                    f"predictions.jsonl ({qid}/{method}): non-consecutive rank {r.get('rank')!r} (expected {r_idx})"
                )
            aid = r.get("article_id")
            if not isinstance(aid, str) or not aid.strip():
                raise EvalError(f"predictions.jsonl ({qid}/{method}): invalid article_id {aid!r}")
            if aid in seen_aids:
                raise EvalError(f"predictions.jsonl ({qid}/{method}): duplicate article_id {aid!r}")
            seen_aids.add(aid)
            if corpus is not None and aid not in corpus.article_by_id:
                raise EvalError(f"predictions.jsonl ({qid}/{method}): unknown article_id {aid!r}")

            score = r.get("score")
            if not isinstance(score, (int, float)) or isinstance(score, bool):
                raise EvalError(f"predictions.jsonl ({qid}/{method}): invalid score {score!r}")
            ensure_finite(float(score), f"{qid}/{method}/score")

            comps = r.get("components")
            if not isinstance(comps, dict):
                raise EvalError(f"predictions.jsonl ({qid}/{method}): components must be object")
            for ck, cv in comps.items():
                if cv is not None and isinstance(cv, (int, float)) and not isinstance(cv, bool):
                    ensure_finite(float(cv), f"{qid}/{method}/components.{ck}")

            shown = r.get("shown_evidence")
            if not isinstance(shown, list):
                raise EvalError(f"predictions.jsonl ({qid}/{method}): shown_evidence must be list")
            for ev in shown:
                if not isinstance(ev, dict):
                    raise EvalError(f"predictions.jsonl ({qid}/{method}): shown_evidence item must be object")
                pid = ev.get("passage_id")
                quote = ev.get("quote")
                if not isinstance(pid, str) or not pid.strip() or not isinstance(quote, str) or not quote.strip():
                    raise EvalError(f"predictions.jsonl ({qid}/{method}): invalid shown_evidence item {ev!r}")
                if corpus is not None:
                    owner = corpus.passage_owner.get(pid)
                    if owner is None:
                        raise EvalError(f"predictions.jsonl ({qid}/{method}): unknown passage_id {pid!r}")
                    if owner != aid:
                        raise EvalError(
                            f"predictions.jsonl ({qid}/{method}): cross-article passage_id {pid!r} "
                            f"(belongs to {owner!r}, listed under {aid!r})"
                        )
                    if quote not in corpus.passage_by_id[pid].text:
                        raise EvalError(
                            f"predictions.jsonl ({qid}/{method}): shown_evidence quote is not verbatim in {pid}"
                        )

        by_key[key] = row

    if len(run_ids) != 1:
        raise EvalError(f"predictions.jsonl must have exactly one run_id, found {sorted(run_ids)}")

    pred_qids = {qid for qid, _m in by_key}
    qrel_qids = set(qrels.keys())
    missing_qids = sorted(qrel_qids - pred_qids)
    extra_qids = sorted(pred_qids - qrel_qids)
    if missing_qids:
        raise EvalError(f"predictions.jsonl missing queries present in qrels: {missing_qids}")
    if extra_qids:
        raise EvalError(f"predictions.jsonl has extra queries absent from qrels: {extra_qids}")

    ordered_methods = [m for m in ALL_METHODS if m in methods_seen]
    if require_full_5_methods:
        if ordered_methods != list(ALL_METHODS):
            missing_m = [m for m in ALL_METHODS if m not in methods_seen]
            raise EvalError(f"Incomplete run: missing methods {missing_m}")
        if len(by_key) != 5 * len(qrel_qids):
            raise EvalError(f"Incomplete run: expected {5 * len(qrel_qids)} rows, got {len(by_key)}")
    else:
        for qid in qrel_qids:
            for m in ordered_methods:
                if (qid, m) not in by_key:
                    raise EvalError(f"Incomplete run: missing ({qid}, {m})")

    return by_key, next(iter(run_ids)), ordered_methods


def _compute_ndcg_at_k(results: list[dict[str, Any]], grade_map: dict[str, int], k: int = 5) -> float:
    dcg = 0.0
    for rank, r in enumerate(results[:k], start=1):
        g = grade_map.get(r["article_id"], 0)
        if g > 0:
            dcg += ((2**g) - 1) / math.log2(rank + 1)
    ideal_grades = sorted(grade_map.values(), reverse=True)[:k]
    idcg = sum(((2**g) - 1) / math.log2(rank + 1) for rank, g in enumerate(ideal_grades, start=1))
    if idcg <= 0.0:
        return 0.0
    return ensure_finite(dcg / idcg, "ndcg_at_5")


def _check_evidence_supported(
    results: list[dict[str, Any]],
    grade_map: dict[str, int],
    acceptable_sets: list[list[dict[str, Any]]],
    top_k: int = 3,
) -> bool:
    """Evaluate highest-ranked relevant article within top_k against acceptable_sets."""
    hit_article: dict[str, Any] | None = None
    for r in results[:top_k]:
        if grade_map.get(r["article_id"], 0) >= 1:
            hit_article = r
            break
    if hit_article is None:
        return False
    shown = hit_article.get("shown_evidence") or []
    if not shown:
        return False
    hit_aid = hit_article["article_id"]

    for aset in acceptable_sets:
        if all(
            req["article_id"] == hit_aid
            and any(ev["passage_id"] == req["passage_id"] and req["quote"] in ev["quote"] for ev in shown)
            for req in aset
        ):
            return True
    return False


def _ratio_block(num: int, den: int) -> dict[str, Any]:
    return {
        "numerator": num,
        "denominator": den,
        "rate": (num / den) if den > 0 else None,
    }


def _aggregate_subset(
    rows: list[dict[str, Any]],
    preds_by_key: dict[tuple[str, str], dict[str, Any]],
    qrels: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    ans_rows = [r for r in rows if qrels[r["query_id"]]["answerable"]]
    ev_rows = [
        r
        for r in rows
        if qrels[r["query_id"]]["answerable"] and qrels[r["query_id"]]["requires_evidence"]
    ]
    unans_rows = [r for r in rows if not qrels[r["query_id"]]["answerable"]]

    hit3_num = sum(1 for r in ans_rows if r["article_hit_at_3"] is True)
    ans_hit3_not_abstained = sum(
        1
        for r in ans_rows
        if r["article_hit_at_3"] is True and not preds_by_key[(r["query_id"], r["method"])]["abstained"]
    )
    ndcg_vals = [r["ndcg_at_5"] for r in ans_rows if r["ndcg_at_5"] is not None]
    ev_sup_num = sum(1 for r in ev_rows if r["evidence_supported"] is True)
    ev_hit_rows = [r for r in ev_rows if r["article_hit_at_3"] is True]
    ev_miss_num = sum(1 for r in ev_hit_rows if r["article_hit_evidence_miss"] is True)

    unans_false_num = sum(1 for r in unans_rows if r["unanswerable_false_answer"] is True)
    unans_abstained_num = sum(
        1 for r in unans_rows if preds_by_key[(r["query_id"], r["method"])]["abstained"] is True
    )

    per_query_medians = [
        float(statistics.median(preds_by_key[(r["query_id"], r["method"])]["timing_ms"]))
        for r in rows
    ]

    return {
        "query_count": len(rows),
        "answerable_count": len(ans_rows),
        "unanswerable_count": len(unans_rows),
        "article_hit_at_3": _ratio_block(hit3_num, len(ans_rows)),
        "answered_and_hit_at_3": _ratio_block(ans_hit3_not_abstained, len(ans_rows)),
        "ndcg_at_5": {
            "sum": sum(ndcg_vals),
            "denominator": len(ndcg_vals),
            "mean": (sum(ndcg_vals) / len(ndcg_vals)) if ndcg_vals else None,
        },
        "evidence_supported": _ratio_block(ev_sup_num, len(ev_rows)),
        "article_hit_evidence_miss": _ratio_block(ev_miss_num, len(ev_hit_rows)),
        "unanswerable_abstained": _ratio_block(unans_abstained_num, len(unans_rows)),
        "unanswerable_false_answer": _ratio_block(unans_false_num, len(unans_rows)),
        "latency_ms": {
            "quantile_method": "linear_type7",
            "query_count": len(per_query_medians),
            "p50": percentile_linear(per_query_medians, 0.50),
            "p95": percentile_linear(per_query_medians, 0.95),
            "mean": (sum(per_query_medians) / len(per_query_medians)) if per_query_medians else None,
            "min": min(per_query_medians) if per_query_medians else None,
            "max": max(per_query_medians) if per_query_medians else None,
        },
    }


def _extract_case_studies(
    score_by_key: dict[tuple[str, str], dict[str, Any]],
    preds_by_key: dict[tuple[str, str], dict[str, Any]],
    qrels: dict[str, dict[str, Any]],
    methods: list[str],
) -> dict[str, Any]:
    """Identify real improvement and regression/tie cases comparing E5 (or E4) vs E3 (or E2)."""
    baseline = "E3" if "E3" in methods else methods[0]
    candidate = "E5" if "E5" in methods else ("E4" if "E4" in methods else methods[-1])

    improvements: list[dict[str, Any]] = []
    regressions: list[dict[str, Any]] = []
    ties: list[dict[str, Any]] = []

    for qid in sorted(qrels.keys()):
        qrel = qrels[qid]
        if not qrel["answerable"]:
            continue
        sb = score_by_key[(qid, baseline)]
        sc = score_by_key[(qid, candidate)]
        pb = preds_by_key[(qid, baseline)]
        pc = preds_by_key[(qid, candidate)]

        delta_ndcg = float(sc["ndcg_at_5"] or 0.0) - float(sb["ndcg_at_5"] or 0.0)
        b_hit = bool(sb["article_hit_at_3"])
        c_hit = bool(sc["article_hit_at_3"])
        b_ev = bool(sb["evidence_supported"])
        c_ev = bool(sc["evidence_supported"])

        entry = {
            "query_id": qid,
            "stratum": qrel["stratum"],
            "baseline_method": baseline,
            "candidate_method": candidate,
            "delta_ndcg_at_5": delta_ndcg,
            "baseline": {
                "article_hit_at_3": sb["article_hit_at_3"],
                "ndcg_at_5": sb["ndcg_at_5"],
                "evidence_supported": sb["evidence_supported"],
                "top1": pb["results"][0] if pb["results"] else None,
            },
            "candidate": {
                "article_hit_at_3": sc["article_hit_at_3"],
                "ndcg_at_5": sc["ndcg_at_5"],
                "evidence_supported": sc["evidence_supported"],
                "top1": pc["results"][0] if pc["results"] else None,
            },
        }
        if delta_ndcg > 1e-9 or (c_hit and not b_hit) or (c_ev and not b_ev):
            improvements.append(entry)
        elif delta_ndcg < -1e-9 or (b_hit and not c_hit) or (b_ev and not c_ev):
            regressions.append(entry)
        else:
            ties.append(entry)

    improvements.sort(key=lambda x: (-x["delta_ndcg_at_5"], x["query_id"]))
    regressions.sort(key=lambda x: (x["delta_ndcg_at_5"], x["query_id"]))

    return {
        "compared": {"baseline": baseline, "candidate": candidate},
        "improvement_example": improvements[0] if improvements else None,
        "regression_or_tie_example": regressions[0] if regressions else (ties[0] if ties else None),
        "counts": {
            "improvements": len(improvements),
            "regressions": len(regressions),
            "ties": len(ties),
        },
    }


def _fmt_ratio(block: dict[str, Any]) -> str:
    num = block["numerator"]
    den = block["denominator"]
    rate = block["rate"]
    if rate is None:
        return f"{num}/{den} (N/A)"
    return f"{num}/{den} ({rate * 100:.1f}%)"


def _fmt_float(val: float | None, digits: int = 4) -> str:
    if val is None:
        return "N/A"
    return f"{val:.{digits}f}"


def render_summary_markdown(summary: dict[str, Any]) -> str:
    lines: list[str] = [
        f"# SCUT Insight Retrieval Evaluation Summary (`{summary['run_id']}`)",
        "",
        f"- **Protocol**: `{summary['protocol_version']}`",
        f"- **Corpus**: `{summary['corpus_version']}` (`corpus_sha256={summary['corpus_sha256']}`)",
        f"- **Queries**: {summary['query_count']} (answerable={summary['answerable_count']}, unanswerable={summary['unanswerable_count']})",
        f"- **Abstention policy**: `{summary['abstention_policy']}`",
        "",
        "## Overall Micro-Average Metrics (E1–E5)",
        "",
        "| Method | Hit@3 | Answered & Hit@3 | nDCG@5 | Evidence Supported | Hit & Evidence Miss | Unans Abstained | Unans False Cand | Latency P50 (ms) | Latency P95 (ms) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for m, mdata in summary["methods"].items():
        ov = mdata["overall"]
        lines.append(
            "| {m} | {hit3} | {ahit3} | {ndcg} | {ev} | {miss} | {uabs} | {ufalse} | {p50} | {p95} |".format(
                m=m,
                hit3=_fmt_ratio(ov["article_hit_at_3"]),
                ahit3=_fmt_ratio(ov["answered_and_hit_at_3"]),
                ndcg=_fmt_float(ov["ndcg_at_5"]["mean"], 4),
                ev=_fmt_ratio(ov["evidence_supported"]),
                miss=_fmt_ratio(ov["article_hit_evidence_miss"]),
                uabs=_fmt_ratio(ov["unanswerable_abstained"]),
                ufalse=_fmt_ratio(ov["unanswerable_false_answer"]),
                p50=_fmt_float(ov["latency_ms"]["p50"], 2),
                p95=_fmt_float(ov["latency_ms"]["p95"], 2),
            )
        )

    lines.extend(["", "## Per-Stratum Breakdown", ""])
    for stratum in ("exact", "paraphrase", "time", "unanswerable"):
        lines.append(f"### Stratum: `{stratum}`")
        lines.append("")
        if stratum == "unanswerable":
            lines.append("| Method | Abstained | False Candidate |")
            lines.append("|---|---:|---:|")
            for m, mdata in summary["methods"].items():
                st = mdata["by_stratum"].get(stratum)
                if not st:
                    continue
                lines.append(
                    f"| {m} | {_fmt_ratio(st['unanswerable_abstained'])} | {_fmt_ratio(st['unanswerable_false_answer'])} |"
                )
        else:
            lines.append("| Method | Hit@3 | nDCG@5 | Evidence Supported | Hit & Evidence Miss |")
            lines.append("|---|---:|---:|---:|---:|")
            for m, mdata in summary["methods"].items():
                st = mdata["by_stratum"].get(stratum)
                if not st:
                    continue
                lines.append(
                    f"| {m} | {_fmt_ratio(st['article_hit_at_3'])} | {_fmt_float(st['ndcg_at_5']['mean'], 4)} | "
                    f"{_fmt_ratio(st['evidence_supported'])} | {_fmt_ratio(st['article_hit_evidence_miss'])} |"
                )
        lines.append("")

    if any(mdata["by_language"] for mdata in summary["methods"].values()):
        lines.extend(["## Per-Language Breakdown", ""])
        langs = sorted({lang for mdata in summary["methods"].values() for lang in mdata["by_language"]})
        for lang in langs:
            lines.append(f"### Language: `{lang}`")
            lines.append("")
            lines.append("| Method | Hit@3 | nDCG@5 | Evidence Supported | Unans Abstained |")
            lines.append("|---|---:|---:|---:|---:|")
            for m, mdata in summary["methods"].items():
                lb = mdata["by_language"].get(lang)
                if not lb:
                    continue
                lines.append(
                    f"| {m} | {_fmt_ratio(lb['article_hit_at_3'])} | {_fmt_float(lb['ndcg_at_5']['mean'], 4)} | "
                    f"{_fmt_ratio(lb['evidence_supported'])} | {_fmt_ratio(lb['unanswerable_abstained'])} |"
                )
            lines.append("")

    cs = summary.get("case_studies", {})
    lines.extend(["## Automatic Case Studies", ""])
    imp = cs.get("improvement_example")
    if imp:
        lines.append(
            f"- **Improvement (`{imp['query_id']}`, stratum=`{imp['stratum']}`)**: "
            f"{imp['baseline_method']} nDCG@5={_fmt_float(imp['baseline']['ndcg_at_5'], 4)} "
            f"(Hit@3={imp['baseline']['article_hit_at_3']}, Ev={imp['baseline']['evidence_supported']}) → "
            f"{imp['candidate_method']} nDCG@5={_fmt_float(imp['candidate']['ndcg_at_5'], 4)} "
            f"(Hit@3={imp['candidate']['article_hit_at_3']}, Ev={imp['candidate']['evidence_supported']})."
        )
    else:
        lines.append("- **Improvement**: none observed between compared methods.")
    reg = cs.get("regression_or_tie_example")
    if reg:
        kind = "Regression" if reg["delta_ndcg_at_5"] < -1e-9 else "Tie"
        lines.append(
            f"- **{kind} (`{reg['query_id']}`, stratum=`{reg['stratum']}`)**: "
            f"{reg['baseline_method']} nDCG@5={_fmt_float(reg['baseline']['ndcg_at_5'], 4)} "
            f"(Hit@3={reg['baseline']['article_hit_at_3']}, Ev={reg['baseline']['evidence_supported']}) vs "
            f"{reg['candidate_method']} nDCG@5={_fmt_float(reg['candidate']['ndcg_at_5'], 4)} "
            f"(Hit@3={reg['candidate']['article_hit_at_3']}, Ev={reg['candidate']['evidence_supported']})."
        )
    lines.append("")
    return "\n".join(lines)


def _resolve_corpus_for_score(run_meta: dict[str, Any], cli_corpus: Path | None) -> LoadedCorpus:
    corpus_cfg = run_meta.get("config_snapshot", {}).get("corpus")
    if cli_corpus is not None:
        return load_and_verify_corpus(cli_corpus, corpus_cfg)
    cpath_str = run_meta.get("corpus_path")
    if isinstance(cpath_str, str) and cpath_str.strip():
        raw_path = Path(cpath_str)
        candidates = [raw_path] if raw_path.is_absolute() else [raw_path, PROJECT_ROOT / raw_path]
        for cand in candidates:
            if cand.exists() and cand.is_file():
                return load_and_verify_corpus(cand, corpus_cfg)
    raise EvalError(
        f"Unable to locate frozen corpus from run metadata corpus_path={cpath_str!r}. "
        "Pass `--corpus <path/to/corpus_frozen.json>` explicitly so passage ownership and verbatim quotes can be verified."
    )


def execute_score(
    *,
    run_dir: Path,
    qrels_path: Path,
    out_dir: Path,
    corpus_path: Path | None = None,
    allow_partial_methods: bool = False,
) -> dict[str, Any]:
    run_dir = run_dir.resolve()
    pred_path = run_dir / "predictions.jsonl"
    run_meta_path = run_dir / "metadata.json"
    if not pred_path.is_file():
        raise EvalError(f"Missing predictions.jsonl in run directory: {run_dir}")
    if not run_meta_path.is_file():
        raise EvalError(f"Missing metadata.json in run directory: {run_dir}")

    try:
        run_meta = json.loads(run_meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise EvalError(f"Invalid JSON in {run_meta_path}: {exc}") from exc
    if not isinstance(run_meta, dict):
        raise EvalError(f"Invalid run metadata in {run_meta_path}: root must be a JSON object")

    expected_corpus_sha = str(run_meta.get("corpus_sha256", "")).strip()
    if not expected_corpus_sha:
        raise EvalError("run metadata.json missing corpus_sha256")

    expected_pred_sha = run_meta.get("predictions_sha256")
    if not isinstance(expected_pred_sha, str) or not expected_pred_sha.strip():
        raise EvalError(
            f"run metadata.json ({run_meta_path}) missing required 'predictions_sha256'; "
            "refusing to score unverified predictions.jsonl"
        )
    pred_sha = sha256_file(pred_path)
    if pred_sha != expected_pred_sha.strip():
        raise EvalError(
            f"predictions.jsonl SHA-256 mismatch: metadata records {expected_pred_sha.strip()}, "
            f"actual file is {pred_sha}"
        )

    corpus = _resolve_corpus_for_score(run_meta, corpus_path)
    if corpus.corpus_sha256 != expected_corpus_sha:
        raise EvalError(
            f"Resolved corpus SHA-256 ({corpus.corpus_sha256}) does not match run metadata ({expected_corpus_sha})"
        )

    qrels, qrels_sha = load_and_validate_qrels(
        qrels_path, expected_corpus_sha256=expected_corpus_sha, corpus=corpus
    )
    pred_rows = read_jsonl(pred_path, "predictions.jsonl")

    preds_by_key, run_id, methods = _validate_prediction_rows(
        pred_rows,
        qrels=qrels,
        expected_corpus_sha256=expected_corpus_sha,
        corpus=corpus,
        require_full_5_methods=not allow_partial_methods,
    )

    cfg_snap = run_meta.get("config_snapshot", {})
    scoring_cfg = cfg_snap.get("scoring", {})
    hit_k = int(scoring_cfg.get("hit_at_k", 3))
    ndcg_k = int(scoring_cfg.get("ndcg_at_k", 5))
    ev_k = int(scoring_cfg.get("evidence_top_k", 3))

    score_rows: list[dict[str, Any]] = []
    score_by_key: dict[tuple[str, str], dict[str, Any]] = {}
    for qid in sorted(qrels.keys()):
        qrel = qrels[qid]
        grade_map = {a["article_id"]: int(a["grade"]) for a in qrel["articles"]}
        answerable = bool(qrel["answerable"])
        req_ev = bool(qrel["requires_evidence"])

        for method in methods:
            pred = preds_by_key[(qid, method)]
            results = pred["results"]

            if not answerable:
                hit3 = None
                ndcg5 = None
                ev_sup = None
                hit_ev_miss = None
                unans_false = not bool(pred["abstained"])
            else:
                hit3 = any(grade_map.get(r["article_id"], 0) >= 1 for r in results[:hit_k])
                ndcg5 = _compute_ndcg_at_k(results, grade_map, k=ndcg_k)
                if req_ev:
                    ev_sup = _check_evidence_supported(
                        results, grade_map, qrel["acceptable_sets"], top_k=ev_k
                    )
                    hit_ev_miss = bool(hit3 and not ev_sup)
                else:
                    ev_sup = None
                    hit_ev_miss = None
                unans_false = None

            srow = {
                "run_id": run_id,
                "query_id": qid,
                "method": method,
                "article_hit_at_3": hit3,
                "ndcg_at_5": ndcg5,
                "evidence_supported": ev_sup,
                "article_hit_evidence_miss": hit_ev_miss,
                "unanswerable_false_answer": unans_false,
            }
            score_rows.append(srow)
            score_by_key[(qid, method)] = srow

    query_languages: dict[str, str] = run_meta.get("query_languages") or {}
    methods_summary: dict[str, Any] = {}
    for method in methods:
        m_rows = [r for r in score_rows if r["method"] == method]
        by_stratum: dict[str, Any] = {}
        for stratum in ("exact", "paraphrase", "time", "unanswerable"):
            s_rows = [r for r in m_rows if qrels[r["query_id"]]["stratum"] == stratum]
            if s_rows:
                by_stratum[stratum] = _aggregate_subset(s_rows, preds_by_key, qrels)

        by_language: dict[str, Any] = {}
        if query_languages:
            langs = sorted({query_languages[r["query_id"]] for r in m_rows if r["query_id"] in query_languages})
            for lang in langs:
                l_rows = [r for r in m_rows if query_languages.get(r["query_id"]) == lang]
                if l_rows:
                    by_language[lang] = _aggregate_subset(l_rows, preds_by_key, qrels)

        methods_summary[method] = {
            "overall": _aggregate_subset(m_rows, preds_by_key, qrels),
            "by_stratum": by_stratum,
            "by_language": by_language,
        }

    answerable_cnt = sum(1 for q in qrels.values() if q["answerable"])
    unanswerable_cnt = len(qrels) - answerable_cnt
    summary: dict[str, Any] = {
        "protocol_version": run_meta.get("protocol_version", "scut-eval-v1"),
        "run_id": run_id,
        "corpus_version": run_meta.get("corpus_version"),
        "corpus_sha256": expected_corpus_sha,
        "abstention_policy": cfg_snap.get("abstention_policy", {}).get("mode", "empty_only"),
        "query_count": len(qrels),
        "answerable_count": answerable_cnt,
        "unanswerable_count": unanswerable_cnt,
        "methods": methods_summary,
        "case_studies": _extract_case_studies(score_by_key, preds_by_key, qrels, methods),
    }

    summary_md = render_summary_markdown(summary)

    # Atomic staging publish
    out_dir = out_dir.resolve()
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    staging_dir = out_dir.parent / f".{out_dir.name}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}"
    staging_dir.mkdir(parents=True, exist_ok=False)
    try:
        scores_path = staging_dir / "scores.jsonl"
        summary_json_path = staging_dir / "summary.json"
        summary_md_path = staging_dir / "summary.md"

        write_jsonl(scores_path, score_rows)
        write_json(summary_json_path, summary)
        summary_md_path.write_text(summary_md, encoding="utf-8")

        score_meta = {
            "protocol_version": summary["protocol_version"],
            "run_id": run_id,
            "scored_at": datetime.now(timezone.utc).isoformat(),
            "script_commit": get_git_commit(),
            "script_git_dirty": get_git_dirty(),
            "data_baseline_commit": run_meta.get("data_baseline_commit"),
            "corpus_version": run_meta.get("corpus_version"),
            "corpus_sha256": expected_corpus_sha,
            "run_dir": str(run_dir),
            "predictions_sha256": pred_sha,
            "qrels_path": str(qrels_path),
            "qrels_sha256": qrels_sha,
            "scores_sha256": sha256_file(scores_path),
            "summary_json_sha256": sha256_file(summary_json_path),
            "summary_md_sha256": sha256_file(summary_md_path),
            "score_row_count": len(score_rows),
            "corpus_verified_during_score": corpus is not None,
        }
        write_json(staging_dir / "metadata.json", score_meta)
        atomic_publish_dir(staging_dir, out_dir)
    except Exception:
        shutil.rmtree(staging_dir, ignore_errors=True)
        raise

    return summary


def cmd_score(args: argparse.Namespace) -> int:
    summary = execute_score(
        run_dir=Path(args.run),
        qrels_path=Path(args.qrels),
        out_dir=Path(args.out),
        corpus_path=Path(args.corpus) if args.corpus else None,
        allow_partial_methods=bool(args.allow_partial),
    )
    print(
        json.dumps(
            {
                "status": "ok",
                "run_id": summary["run_id"],
                "out": str(Path(args.out).resolve()),
                "query_count": summary["query_count"],
                "methods": {
                    m: {
                        "hit3": d["overall"]["article_hit_at_3"],
                        "ndcg5": d["overall"]["ndcg_at_5"]["mean"],
                        "evidence_supported": d["overall"]["evidence_supported"],
                        "latency_p50_ms": d["overall"]["latency_ms"]["p50"],
                    }
                    for m, d in summary["methods"].items()
                },
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


# ---------------------------------------------------------------------------
# CLI Entry Point
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="run_eval.py",
        description="SCUT Insight Dec 25 independent retrieval evaluation CLI (E1-E5).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_prep = sub.add_parser(
        "prepare-model",
        help="Pre-download pinned intfloat/multilingual-e5-small snapshot and verify SHA-256.",
    )
    p_prep.add_argument("--config", default="benchmarks/config.v1.json", help="Path to frozen benchmark config.")
    p_prep.add_argument("--model-dir", default=None, help="Target local directory for model snapshot.")

    p_rank = sub.add_parser(
        "rank",
        help="Run strictly offline E1-E5 ranking on a query set and emit predictions.jsonl + metadata.json.",
    )
    p_rank.add_argument("--corpus", required=True, help="Path to frozen corpus JSON (or SQLite DB).")
    p_rank.add_argument("--queries", required=True, help="Path to queries.jsonl.")
    p_rank.add_argument("--config", required=True, help="Path to frozen benchmark config JSON.")
    p_rank.add_argument("--out", required=True, help="Output directory (published atomically).")
    p_rank.add_argument("--model-dir", default=None, help="Override local offline model directory for E4/E5.")
    p_rank.add_argument("--run-id", default=None, help="Optional explicit run_id.")
    p_rank.add_argument("--methods", default=None, help="Optional comma-separated subset of methods (default: E1..E5).")

    p_score = sub.add_parser(
        "score",
        help="Validate predictions.jsonl against qrels.jsonl and output scores.jsonl + summary.",
    )
    p_score.add_argument("--run", required=True, help="Directory produced by `rank` (predictions.jsonl + metadata.json).")
    p_score.add_argument("--qrels", required=True, help="Path to qrels.jsonl.")
    p_score.add_argument("--out", required=True, help="Output directory for scores.jsonl, summary.json, summary.md.")
    p_score.add_argument("--corpus", default=None, help="Optional corpus JSON/DB override for passage/quote verification.")
    p_score.add_argument(
        "--allow-partial",
        action="store_true",
        help="Allow scoring runs that ran a subset of methods instead of full 5-method mode.",
    )

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        if args.command == "prepare-model":
            return cmd_prepare_model(args)
        if args.command == "rank":
            return cmd_rank(args)
        if args.command == "score":
            return cmd_score(args)
        raise EvalError(f"Unknown command: {args.command!r}")
    except EvalError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
