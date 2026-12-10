"""Python BM25 & TF-IDF retrieval engine with passage-level evidence and recency support.

Implements the exact `/api/search` response contract consumed by the SCUT Insight frontend.
"""

from __future__ import annotations

import math
import re
import time
from collections import Counter
from dataclasses import dataclass
from typing import Any

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import linear_kernel

from .cleaner import normalize_for_search
from .models import Article, Passage

STOPWORDS = set(
    "a an the of to in on for and or with by at from as is are was were be been "
    "this that these those it its into about after before than then over under "
    "what which who how do does did can will would should could has have had "
    "our their his her they we you i me my news scut find show tell please related".split()
)

RECENCY_RE = re.compile(r"\b(latest|recent|recently|newest|new)\b|最近|最新|近期", re.I)

# Transparent Chinese/synonym query expansion table (displayed explicitly to the user in UI)
QUERY_EXPAND: dict[str, list[str]] = {
    "国际合作": ["international", "cooperation", "partner", "joint", "collaboration", "delegation"],
    "international cooperation": ["partner", "joint", "collaboration", "delegation"],
    "collaboration": ["cooperation", "joint", "partner"],
    "cooperation": ["collaboration", "joint", "partner"],
    "科研": ["research", "researcher", "study", "science", "nature"],
    "科研成果": ["research", "achievement", "study", "science", "paper"],
    "achievement": ["research", "prize", "award", "breakthrough"],
    "学生交流": ["exchange", "visiting", "overseas", "student"],
    "交流": ["exchange", "visiting", "delegation"],
    "人才培养": ["student", "education", "talent", "training", "engineer"],
    "校园活动": ["campus", "festival", "culture", "choir", "art"],
    "人工智能": ["artificial", "intelligence", "ai", "network"],
    "能源": ["energy", "battery", "solar", "hydrogen", "carbon"],
    "储能": ["energy", "storage", "battery"],
    "机器人": ["robot", "robotic", "robotics", "mechanical"],
    "材料": ["material", "polymer", "concrete"],
    "环境": ["environment", "ocean", "marine", "nitrogen", "aerosol"],
    "海洋": ["marine", "ocean", "nitrogen", "aerosol"],
}


def tokenize(text: str) -> list[str]:
    """English tokenizer preserving alphanumeric terms (e.g. co2, 31st) and light singularization."""
    norm = normalize_for_search(text)
    raw = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", norm)
    tokens: list[str] = []
    for item in raw:
        for w in item.split("-"):
            if not w or w in STOPWORDS:
                continue
            if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
                w = w[:-1]
            tokens.append(w)
    return tokens


def parse_query(q: str) -> dict[str, Any]:
    """Parse natural-language query into original terms, transparent expansions, and recency flag."""
    recency = bool(RECENCY_RE.search(q or ""))
    bare = RECENCY_RE.sub(" ", q or "")
    own = list(dict.fromkeys(tokenize(bare)))
    lower = bare.lower()

    added_raw: list[str] = []
    for key, vals in QUERY_EXPAND.items():
        if key in lower:
            added_raw.extend(tokenize(" ".join(vals)))

    own_set = set(own)
    added = [t for t in dict.fromkeys(added_raw) if t not in own_set]
    return {
        "terms": own + added,
        "own": own,
        "added": added,
        "recency": recency,
    }


@dataclass
class _BM25Index:
    tf: list[Counter[str]]
    df: dict[str, int]
    lengths: list[int]
    avg_len: float
    n_docs: int

    @classmethod
    def build(cls, docs: list[list[str]]) -> _BM25Index:
        tf: list[Counter[str]] = []
        df: dict[str, int] = {}
        lengths: list[int] = []
        for toks in docs:
            c = Counter(toks)
            tf.append(c)
            lengths.append(len(toks))
            for term in c:
                df[term] = df.get(term, 0) + 1
        avg_len = sum(lengths) / max(1, len(lengths))
        return cls(tf=tf, df=df, lengths=lengths, avg_len=avg_len, n_docs=len(docs))

    def score_doc(self, idx: int, terms: list[str], k1: float = 1.2, b: float = 0.75) -> tuple[float, list[str]]:
        if not terms or self.n_docs == 0:
            return 0.0, []
        doc_tf = self.tf[idx]
        doc_len = self.lengths[idx]
        score = 0.0
        hits: list[str] = []
        for term in terms:
            f = doc_tf.get(term, 0)
            if not f:
                continue
            df_t = self.df[term]
            # Lucene/BM25+ safe positive IDF so small corpora (N=2..50) never produce IDF <= 0
            idf = math.log(1.0 + (self.n_docs - df_t + 0.5) / (df_t + 0.5))
            denom = f + k1 * (1.0 - b + b * doc_len / max(1.0, self.avg_len))
            score += idf * (f * (k1 + 1.0)) / denom
            hits.append(term)
        return score, hits


SUPPORTED_METHODS = ("bm25", "tfidf")


class SearchEngine:
    """In-memory Python BM25 + TF-IDF passage & title retrieval engine."""

    def __init__(self, articles: list[Article], corpus_version: str = "unversioned") -> None:
        self.corpus_version = corpus_version
        self.articles: list[Article] = []
        self.by_id: dict[str, Article] = {}
        self.passages: list[tuple[Article, Passage]] = []
        self._p_bm25 = _BM25Index.build([])
        self._t_bm25 = _BM25Index.build([])
        self._p_tfidf: TfidfVectorizer | None = None
        self._p_matrix = None
        self._t_tfidf: TfidfVectorizer | None = None
        self._t_matrix = None
        self.build(articles, corpus_version=corpus_version)

    def build(self, articles: list[Article], corpus_version: str | None = None) -> None:
        if corpus_version is not None:
            self.corpus_version = corpus_version
        self.articles = list(articles)
        self.by_id = {a.article_id: a for a in self.articles}
        self.passages = [(a, p) for a in self.articles for p in a.passages]

        self._p_bm25 = _BM25Index.build([tokenize(p.text) for _, p in self.passages])
        self._t_bm25 = _BM25Index.build([tokenize(a.title) for a in self.articles])

        if self.passages:
            self._p_tfidf = TfidfVectorizer(tokenizer=tokenize, lowercase=False, token_pattern=None)
            try:
                self._p_matrix = self._p_tfidf.fit_transform([p.text for _, p in self.passages])
            except ValueError:
                self._p_tfidf = None
                self._p_matrix = None
        if self.articles:
            self._t_tfidf = TfidfVectorizer(tokenizer=tokenize, lowercase=False, token_pattern=None)
            try:
                self._t_matrix = self._t_tfidf.fit_transform([a.title for a in self.articles])
            except ValueError:
                self._t_tfidf = None
                self._t_matrix = None

    def _phrase_bonus(self, text: str, own_terms: list[str]) -> float:
        """Small proximity bonus when consecutive original query terms appear as an exact phrase."""
        if len(own_terms) < 2:
            return 0.0
        norm = normalize_for_search(text)
        phrase = " ".join(own_terms[:3])
        if phrase in norm:
            return 0.15
        return 0.0

    def search(
        self,
        q: str,
        *,
        topic: str | None = None,
        month: str | None = None,
        title_weight: float = 0.3,
        method: str = "bm25",
        top_k: int | None = None,
    ) -> dict[str, Any]:
        if method not in SUPPORTED_METHODS:
            raise ValueError(
                f"Unsupported retrieval method: {method!r}. "
                f"Supported methods: {', '.join(SUPPORTED_METHODS)}."
            )
        t0 = time.perf_counter()
        parsed = parse_query(q or "")
        dates = sorted(a.publication_date for a in self.articles if a.publication_date)
        cutoff = dates[-1] if dates else ""

        base = {
            "query": q or "",
            "parsed": parsed,
            "cutoff": cutoff,
            "corpus_version": self.corpus_version,
            "method": method,
            "granularity": "passage+title",
            "title_weight": round(min(1.0, max(0.0, float(title_weight))), 4),
        }
        if not parsed["terms"]:
            base["latency_ms"] = round((time.perf_counter() - t0) * 1000, 2)
            return {**base, "status": "blank", "results": []}

        # Step 1: Hard filters first (topic, month)
        allowed = {
            a.article_id
            for a in self.articles
            if (not topic or a.topic == topic)
            and (not month or (a.publication_date or "").startswith(month))
        }

        per_art: dict[str, dict[str, Any]] = {}
        title_scores: dict[str, tuple[float, list[str]]] = {}

        if method == "tfidf":
            if self._p_tfidf is not None and self._t_tfidf is not None:
                q_str = " ".join(parsed["terms"])
                q_p = self._p_tfidf.transform([q_str])
                p_sims = linear_kernel(q_p, self._p_matrix).ravel()
                for i, (art, pas) in enumerate(self.passages):
                    if art.article_id not in allowed:
                        continue
                    sc = float(p_sims[i])
                    if sc <= 0:
                        continue
                    toks = set(tokenize(pas.text))
                    hits = [t for t in parsed["terms"] if t in toks]
                    sc += self._phrase_bonus(pas.text, parsed["own"]) * sc
                    entry = per_art.setdefault(
                        art.article_id, {"body": 0.0, "ev": [], "hit": set(), "best": None}
                    )
                    if sc > entry["body"]:
                        entry["body"] = sc
                        entry["best"] = pas.passage_id
                    entry["ev"].append(pas)
                    entry["hit"].update(hits)

                q_t = self._t_tfidf.transform([q_str])
                t_sims = linear_kernel(q_t, self._t_matrix).ravel()
                for i, art in enumerate(self.articles):
                    if art.article_id not in allowed:
                        continue
                    sc = float(t_sims[i])
                    if sc <= 0:
                        continue
                    toks = set(tokenize(art.title))
                    hits = [t for t in parsed["terms"] if t in toks]
                    sc += self._phrase_bonus(art.title, parsed["own"]) * sc
                    title_scores[art.article_id] = (sc, hits)
        elif method == "bm25":
            # Default: BM25 passage + title scoring
            for i, (art, pas) in enumerate(self.passages):
                if art.article_id not in allowed:
                    continue
                sc, hits = self._p_bm25.score_doc(i, parsed["terms"])
                if sc <= 0:
                    continue
                sc += self._phrase_bonus(pas.text, parsed["own"]) * sc
                entry = per_art.setdefault(
                    art.article_id, {"body": 0.0, "ev": [], "hit": set(), "best": None}
                )
                if sc > entry["body"]:
                    entry["body"] = sc
                    entry["best"] = pas.passage_id
                entry["ev"].append(pas)
                entry["hit"].update(hits)

            for i, art in enumerate(self.articles):
                if art.article_id not in allowed:
                    continue
                sc, hits = self._t_bm25.score_doc(i, parsed["terms"])
                if sc <= 0:
                    continue
                sc += self._phrase_bonus(art.title, parsed["own"]) * sc
                title_scores[art.article_id] = (sc, hits)

        matched_ids = set(per_art.keys()) | set(title_scores.keys())
        if not matched_ids:
            base["latency_ms"] = round((time.perf_counter() - t0) * 1000, 2)
            return {**base, "status": "empty", "results": []}

        max_b = max((v["body"] for v in per_art.values()), default=1e-9) or 1e-9
        max_t = max((v[0] for v in title_scores.values()), default=1e-9) or 1e-9
        w = min(1.0, max(0.0, float(title_weight)))

        rows: list[dict[str, Any]] = []
        date_rank = {d: idx + 1 for idx, d in enumerate(dates)}
        n_dates = max(1, len(dates))

        for aid in matched_ids:
            art = self.by_id[aid]
            b = per_art.get(aid)
            t = title_scores.get(aid)
            body_norm = (b["body"] / max_b) if b else 0.0
            title_norm = (t[0] / max_t) if t else 0.0
            score = (1.0 - w) * body_norm + w * title_norm

            # Recency only adjusts ordering within already-matched set
            if parsed["recency"] and art.publication_date and art.publication_date in date_rank:
                rec_val = date_rank[art.publication_date] / n_dates
                score = score * 0.8 + 0.2 * rec_val

            hits = set(b["hit"] if b else []) | set(t[1] if t else [])
            ev_ids = (
                [p.passage_id for p in sorted(b["ev"], key=lambda p: p.ordinal)]
                if b
                else []
            )
            rows.append(
                {
                    "article_id": aid,
                    "score": round(score, 6),
                    "title_score": round(title_norm, 6),
                    "body_score": round(body_norm, 6),
                    "evidence": ev_ids,
                    "best": b["best"] if b else None,
                    "hit": sorted(hits),
                }
            )

        # Stable deterministic sort: score DESC, publication_date DESC, article_id ASC
        rows.sort(
            key=lambda r: (
                -r["score"],
                self.by_id[r["article_id"]].publication_date or "0000-00-00",
            ),
            reverse=False,
        )
        # Fix date descending cleanly:
        rows.sort(
            key=lambda r: (
                r["score"],
                self.by_id[r["article_id"]].publication_date or "",
            ),
            reverse=True,
        )
        # Secondary deterministic tie-break by article_id ascending
        rows.sort(
            key=lambda r: (
                -r["score"],
                -(int((self.by_id[r["article_id"]].publication_date or "0000-00-00").replace("-", ""))),
                r["article_id"],
            )
        )

        if top_k is not None and top_k > 0:
            rows = rows[:top_k]

        for idx, row in enumerate(rows, 1):
            row["rank"] = idx

        # Check whether any result actually has body passage evidence
        has_any_evidence = any(bool(r["evidence"]) for r in rows)
        status = "ok" if has_any_evidence else "no_reliable_evidence"

        base["latency_ms"] = round((time.perf_counter() - t0) * 1000, 2)
        return {**base, "status": status, "results": rows}
