"""Python BM25 & TF-IDF retrieval engine with passage-level evidence and recency support.

Implements the exact `/api/search` response contract consumed by the SCUT Insight frontend.
"""

from __future__ import annotations

import math
import re
import time
from collections import Counter
from dataclasses import dataclass
from datetime import date
from typing import Any

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import linear_kernel

from . import campus
from .cleaner import normalize_for_search
from .excerpts import missing_fact_anchor, select_excerpt, sentence_spans
from .intent import DAY_PROOF, DAY_QUERY, evidence_for, match_intent
from .models import Article, Passage
from .topics import for_reading

STOPWORDS = set(
    "a an the of to in on for and or with by at from as is are was were be been "
    "this that these those it its into about after before than then over under "
    "what which who how do does did can will would should could has have had "
    "our their his her they we you i me my news scut find show tell please related".split()
)

RECENCY_RE = re.compile(r"\b(latest|recent|recently|newest|new)\b|最近|最新|近期", re.I)

# Transparent Chinese/synonym query expansion table (displayed explicitly to the user in UI)
QUERY_EXPAND: dict[str, list[str]] = {
    "新生": ["freshmen", "freshman"],
    "开学典礼": ["opening", "ceremony"],
    "毕业典礼": ["graduation", "commencement"],
    "软物质": ["soft", "matter"],
    "研讨会": ["symposium", "seminar"],
    "大运会": ["fisu", "university", "games"],
    "捐赠": ["donate", "donated", "donation"],
    "奖牌": ["medals"],
    "免疫治疗": ["immunotherapy", "metalloimmunotherapy"],
    "钴": ["cobalt"],
    "暑假学校": ["summer", "school"],
    "开幕": ["opened", "opens", "launched", "opening"],
    "开营": ["launched", "opening"],
    "结业": ["concluded", "closing"],
    "结束": ["concluded", "closed", "closing"],
    "闭幕": ["closing", "concluded"],
    "国际学生": ["international", "students"],
    "国际教师": ["international", "faculty"],
    "来访": ["visited", "visits", "rector"],
    "到访": ["visited", "visits", "rector"],
    "理工大学校长": ["rector"],
    "混双": ["mixed", "doubles"],
    "混合双打": ["mixed", "doubles"],
    "女双": ["women", "doubles"],
    "男双": ["men", "doubles"],
    "膝盖": ["knee", "joint", "osteoarthritis"],
    "磨损": ["wear", "cartilage"],
    "液滴": ["droplets", "coacervate"],
    "关节炎": ["osteoarthritis", "arthritis"],
    "孔子学院": ["confucius", "institute"],
    "孔院": ["confucius", "institute"],
    "巴里": ["bari", "poliba"],
    "意大利": ["italy", "italian"],
    "揭牌": ["inauguration", "inaugurated", "unveiled", "unveiling"],
    "原计划": ["scheduled"],
    "新加坡": ["singapore"],
    "吉隆坡": ["kuala", "lumpur"],
    "马来西亚": ["malaysia"],
    "杨中民": ["yang", "zhongmin"],
    "瞿金平": ["qu", "jinping"],
    "唐洪武": ["tang", "hongwu"],
    "校长": ["president"],
    "帝国理工": ["imperial", "college", "london"],
    "南洋理工": ["nanyang", "ntu"],
    "文化节": ["culture", "festival", "cultural"],
    "国际文化节": ["international", "culture", "festival"],
    "一等奖": ["first", "prize"],
    "二等奖": ["second", "prize"],
    "三等奖": ["third", "prize"],
    "广场": ["square", "plaza"],
    "广东省": ["guangdong"],
    "科学技术奖": ["science", "technology", "awards"],
    "科技奖": ["science", "technology", "awards"],
    "合唱团": ["choir", "choral", "singers"],
    "国家大剧院": ["national", "centre", "performing", "arts"],
    "海水": ["ocean", "marine"],
    "养分": ["nutrients", "nutrient"],
    "大马": ["malaysia"],
    "球赛": ["tournament", "championship"],
    "冠军": ["win", "won", "title", "champion"],
    "氮循环": ["nitrogen", "cycling"],
    "钙钛矿": ["perovskite"],
    "太阳能电池": ["solar", "cells"],
    "电子显微": ["electron", "microscopy"],
    "成像": ["imaging"],
    "关节": ["joint", "cartilage"],
    "润滑": ["lubrication"],
    "甲醇": ["methanol"],
    "水利": ["water", "conservancy"],
    "亚太经合组织": ["apec"],
    "亚太经合": ["apec"],
    "联合国大学": ["unu"],
    "新工科": ["engineering"],
    "暑期学校": ["summer", "school"],
    "暑校": ["summer", "school"],
    "香港": ["hong", "kong"],
    "研究生": ["postgraduate", "graduate"],
    "羽毛球": ["badminton", "bwf"],
    "碳中和": ["carbon", "neutrality"],
    "氢能": ["hydrogen"],
    "锂电池": ["lithium", "battery"],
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
    "合唱": ["choir", "choral"],
    "艺术": ["art", "artistic"],
    "展演": ["showcase", "recital"],
    "剧院": ["theatre", "theater"],
    "音乐": ["music", "musical"],
    "演唱": ["singing", "singers"],
    "比赛": ["competition", "contest"],
    "奖学金": ["scholarship"],
    "毕业": ["graduation", "graduate"],
    "讲座": ["lecture", "seminar"],
    "人工智能": ["artificial", "intelligence", "ai", "network"],
    "能源": ["energy", "battery", "solar", "hydrogen", "carbon"],
    "储能": ["energy", "storage", "battery"],
    "机器人": ["robot", "robotic", "robotics", "mechanical"],
    "材料": ["material", "polymer", "concrete"],
    "环境": ["environment", "ocean", "marine", "nitrogen", "aerosol"],
    "海洋": ["marine", "ocean", "oceanic"],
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


# Only broad, time-sensitive overviews should favour publications. Keep
# subject-specific searches (e.g. a named award) on the regular ranking path.
_RESEARCH_WORDS = {"research", "scientific", "achievement", "finding", "advance",
                   "breakthrough", "result", "paper", "progress", "discovery", "update"}
_OUTCOME = re.compile(
    r"\b(?:publish(?:ed|es)?|findings?|breakthrough|discover(?:y|ed|s)?|"
    r"develop(?:ed|s)|research paper|new (?:method|strategy|approach))\b", re.I
)


def _research_overview(bare: str, own: list[str]) -> bool:
    if own:
        return "research" in own and set(own) <= _RESEARCH_WORDS
    return bool(re.fullmatch(r"(?:华工|华南理工大学)?(?:有哪些|的)?(?:科研|研究)(?:成果|进展|发现)?(?:有哪些|有什么)?[？?]?", bare.strip()))


def _research_score(article: Article, cutoff: str, relevance: float) -> float:
    """Balance retrieval, publication signals and age relative to this snapshot."""
    lead = article.passages[0].text if article.passages else ""
    publication = bool(_OUTCOME.search(article.title + " " + lead[:650]))
    recent = 0.0
    if article.publication_date and cutoff:
        days = (date.fromisoformat(cutoff) - date.fromisoformat(article.publication_date)).days
        recent = 2 ** (-days / 45)
    return .25 * relevance + .35 * publication + .3 * recent + .1 * (article.topic == "科研进展")


def parse_query(q: str, *, reader=False) -> dict[str, Any]:
    """Parse natural-language query into original terms, transparent expansions, and recency flag."""
    stripped = q.strip()
    if len(stripped) >= 2 and (stripped[0], stripped[-1]) in {('"', '"'), ('“', '”')}:
        phrase = " ".join(stripped[1:-1].split())
        terms = list(dict.fromkeys(tokenize(phrase)))
        return {
            "terms": terms, "own": terms, "added": [], "phrase": phrase,
            "recency": False, "research_overview": False,
        }
    recency = bool(RECENCY_RE.search(q or ""))
    bare = RECENCY_RE.sub(" ", q or "")
    own = list(dict.fromkeys(tokenize(bare)))
    lower = bare.lower()

    added_raw: list[str] = []
    vocabulary = {**QUERY_EXPAND, **campus.SPEC["campusTerms"]} if reader else QUERY_EXPAND
    for key, vals in vocabulary.items():
        if key in lower:
            added_raw.extend(tokenize(" ".join(vals)))

    digest = recency and _research_overview(bare, own)
    if digest:
        # Avoid treating a generic "achievement" as a request for prizes.
        added_raw = tokenize("research paper study findings published developed breakthrough")
    own_set = set(own)
    added = [t for t in dict.fromkeys(added_raw) if t not in own_set]
    return {
        "terms": own + added,
        "own": own,
        "added": added,
        "recency": recency,
        "research_overview": digest,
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
        self.articles = [for_reading(a) for a in articles]
        self.by_id = {a.article_id: a for a in self.articles}
        self._texts = {
            a.article_id: "\n".join([a.publication_date or "", a.title, *(p.text for p in a.passages)])
            for a in self.articles
        }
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
        q = q or ""
        branches = []
        for source in campus.alternatives(q):
            term = campus.normalize(source)
            result = self._rank(term, topic=topic, month=month, title_weight=title_weight, method=method)
            result["query"] = source
            if "phrase" not in result["parsed"]:
                campus.restrict(result, term, self._texts, match_intent(term, reader=True))
                campus.check_counts(result, source, term, self.by_id)
            branches.append(result)

        result = branches[0] if len(branches) == 1 else campus.merge(branches)
        result["query"] = q
        # Apply the caller's limit only after edition constraints and de-duplication.
        if top_k is not None and top_k > 0:
            result["results"] = result["results"][:top_k]
        result["latency_ms"] = round((time.perf_counter() - t0) * 1000, 2)
        return result

    def _rank(self, q, *, topic, month, title_weight, method):
        parsed = parse_query(q, reader=True)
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
        phrase = parsed.get("phrase")
        if not parsed["terms"] and not phrase:
            return {**base, "status": "blank", "results": []}

        intent = None if phrase else match_intent(q, reader=True)
        if intent:
            base["intent"] = intent[0]
        # Step 1: Hard filters first (topic, month)
        allowed = {
            a.article_id
            for a in self.articles
            if (not topic or a.topic == topic)
            and (not month or (a.publication_date or "").startswith(month))
        }

        per_art: dict[str, dict[str, Any]] = {}
        title_scores: dict[str, tuple[float, list[str]]] = {}

        # Filter both channels before normalization. Each quote must
        # appear in a title or within one sentence, not across a boundary.
        exact = {}
        pattern = None
        if phrase:
            literal = r"\s+".join(map(re.escape, phrase.split()))
            pattern = re.compile(
                (r"(?<!\w)" if phrase[0].isalnum() else "") + literal
                + (r"(?!\w)" if phrase[-1].isalnum() else ""), re.IGNORECASE
            )

        terms = parsed["terms"]

        def similarities(vectorizer, matrix):
            if method != "tfidf" or vectorizer is None:
                return None
            query = vectorizer.transform([" ".join(terms)])
            return linear_kernel(query, matrix).ravel()

        def score(index, sims, i, text):
            if method == "bm25":
                value, hits = index.score_doc(i, terms)
            else:
                value = float(sims[i]) if sims is not None else 0.0
                tokens = set(tokenize(text)) if value else set()
                hits = [term for term in terms if term in tokens]
            # A literal can consist entirely of unindexed stop words.
            if pattern:
                return max(1e-9, value), hits
            if value > 0:
                value += self._phrase_bonus(text, parsed["own"]) * value
            return value, hits

        p_sims = similarities(self._p_tfidf, self._p_matrix)
        for i, (art, pas) in enumerate(self.passages):
            if art.article_id not in allowed:
                continue
            if pattern:
                for start, end in sentence_spans(pas.text):
                    text = pas.text[start:end]
                    if pattern.search(text):
                        exact[pas.passage_id] = {
                            "passage_id": pas.passage_id, "start": start,
                            "end": end, "text": text,
                        }
                        break
                else:
                    continue
            sc, hits = score(self._p_bm25, p_sims, i, pas.text)
            if sc <= 0:
                continue
            entry = per_art.setdefault(
                art.article_id, {"body": 0.0, "ev": [], "hit": set(), "best": None}
            )
            if sc > entry["body"]:
                entry["body"] = sc
                entry["best"] = pas.passage_id
            entry["ev"].append(pas)
            entry["hit"].update(hits)

        t_sims = similarities(self._t_tfidf, self._t_matrix)
        for i, art in enumerate(self.articles):
            if art.article_id not in allowed or (pattern and not pattern.search(art.title)):
                continue
            sc, hits = score(self._t_bm25, t_sims, i, art.title)
            if sc > 0:
                title_scores[art.article_id] = (sc, hits)

        matched_ids = set(per_art.keys()) | set(title_scores.keys())
        if not matched_ids:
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
            if parsed["research_overview"]:
                score = _research_score(art, cutoff, score)
            elif parsed["recency"] and art.publication_date and art.publication_date in date_rank:
                rec_val = date_rank[art.publication_date] / n_dates
                score = score * 0.8 + 0.2 * rec_val

            if intent:
                focus = evidence_for(
                    intent, art.title + " " + art.passages[0].text[:480],
                    b["ev"], set(terms), tokenize,
                ) if b else None
                score = 0.56 * score + (0.44 if focus else 0)
                if focus:
                    exact[focus["passage_id"]] = focus
                    b["best"] = focus["passage_id"]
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
                -(int((self.by_id[r["article_id"]].publication_date or "0000-00-00").replace("-", ""))),
                r["article_id"],
            )
        )

        unique_terms = set(terms)
        for idx, row in enumerate(rows, 1):
            row["rank"] = idx
            matches = per_art.get(row["article_id"])
            excerpt = exact.get(row["best"]) or (select_excerpt(
                matches["ev"], preferred_pid=matches["best"], query=q, terms=unique_terms, tokenize=tokenize,
            ) if matches else None)
            row["excerpt"] = excerpt
            if excerpt:
                row["best"] = excerpt["passage_id"]

        # Check whether any result actually has body passage evidence
        has_any_evidence = any(bool(r["evidence"]) for r in rows)
        status = "ok" if has_any_evidence else "no_reliable_evidence"

        # Flag limited evidence separately. Retain related search results for inspection.
        samples = [
            p.text for row in rows[:4] for p in self.by_id[row["article_id"]].passages
            if p.passage_id == row["best"]
        ]
        if not phrase and not any(any(c.isalpha() for c in term) for term in terms):
            base["evidence_notice"] = "numbers_only"
        elif not phrase and intent and not exact:
            base["evidence_notice"] = "missing_action"
        elif (
            intent and intent[0] == "获奖数量" and rows
            and re.search(r"今年|this year", q, re.I)
            and cutoff and cutoff[:4] not in self.by_id[rows[0]["article_id"]].title + " " + " ".join(samples[:1])
        ):
            base["evidence_notice"] = "missing_year"
        elif not phrase and re.search(DAY_QUERY, q, re.I):
            if not any(re.search(DAY_PROOF, t, re.I) for t in samples):
                base["evidence_notice"] = "missing_day"
        elif missing_fact_anchor(q, samples):
            base["evidence_notice"] = "missing_detail"
        return {**base, "status": status, "results": rows}
