# SCUT Insight: A Python-Based News Information Retrieval and Evidence-Grounded Reading System

> **Report Skeleton (Dec 18 Milestone Draft)** — All quantitative evaluation numbers in Section 6 will be populated exclusively from frozen benchmark runs executed by `benchmarks/run_eval.py` and independently reproduced by Codex prior to Dec 25.

## 1. Abstract & Introduction
- **Motivation**: Large Language Models (LLMs) excel at natural language understanding, yet rely on static training snapshots that become outdated for campus-level news and recent research achievements.
- **Objective**: Build an end-to-end, offline-capable Python information processing system for South China University of Technology (SCUT) English News (`https://www.scut.edu.cn/en/Newsw/list.htm`) that supports natural-language queries, ranks relevant articles, highlights verifiable supporting English sentences, and links directly back to the official webpage.

## 2. Requirements & Real SCUT Dataset
- **Target Source & Compliance**: `robots.txt` verification (`Disallow: /previous/, /2011/, /2014/`; `/en/Newsw/` permitted), polite single-threaded sequential fetching (1.2s–1.5s delay), immediate halt on HTTP 403/429, and local HTML file import fallback.
- **Frozen Corpus Summary (`scut-2026-12-10-v2`, parser `bs4-scut-v1.1`)**:
  - **60 real SCUT English News articles**, **195 cleaned passages**, spanning **2026-05-27 to 2026-12-04** (`0` missing publication dates, `0` missing URLs, `0` fetch failures; exact `corpus_sha256` recorded in `data/samples/manifest.json`).
  - **Primary Topic Distribution (rule-based)**: Research (`科研进展`) 31, International Cooperation (`国际合作`) 16, Education & Talent (`人才培养`) 9, Campus Events (`校园活动`) 4.

## 3. System Architecture & Python Implementation
- **Modular Monolith**: `collector.py` → `cleaner.py` → `storage.py` (SQLite) → `retrieval.py` (currently implemented: `bm25`, `tfidf`; planned for Dec 25 benchmark: local dense embedding & RRF) → `ask.py` → `importer.py` (decoupled background jobs + replayable SSE) → `app.py` (FastAPI) & `cli.py`.
- **Key Engineering Challenges & Solutions**:
  1. *Legacy TLS Handshake Failure (`SSLV3_ALERT_HANDSHAKE_FAILURE`)*: Solved via custom `LegacyTLSAdapter` (`DEFAULT:@SECLEVEL=1`) while keeping certificate verification enabled.
  2. *HTML Boilerplate Leakage (BeautifulSoup vs. Trafilatura)*: Across all 60 frozen SCUT articles, `Trafilatura` output 560 lines containing **360 lines matching campus-footer boilerplate rules** (6 lines per article: campus addresses, phone, admissions email, ICP copyright), whereas targeted `BeautifulSoup` extraction on `.wp_articlecontent` yielded **195 clean paragraphs with 0 boilerplate matches** while preserving Unicode symbols such as `CO₂`. *(Note: units are paragraphs for BS4 and lines for Trafilatura; the count difference reflects boilerplate removal and block granularity, not body recall directly.)*
  3. *Mixed `<div>`/`<p>` DOM & Inline Tag Whitespace (Caught via Independent Review)*: Independent DOM audit of `v1` (`194` passages) revealed that `c640a60252.html` placed its 856-character lead paragraph in a direct `<div>` sibling before `<p>` tags, and 4 articles gained stray spaces around inline `<sup>`/`<i>` tags (e.g., `33 rd`). Upgrading to `bs4-scut-v1.1` (DOM-order leaf-block extraction with raw inline concatenation) restored the lead paragraph (`194 → 195` passages) and eliminated inline spacing artifacts, published as immutable version `scut-2026-12-10-v2`.
  4. *Chinese Month Dates on English List Pages*: SCUT detail pages omit publication dates while list pages encode them in Chinese months (e.g., `十二月 04, 2026`); resolved via Gregorian-calendar-validated Chinese/English/ISO date parsing without ever fabricating dates from fetch timestamps.
  5. *Version-Safe Passage IDs & Corpus Digest*: Within a corpus snapshot, `{article_id}-v{body_version}-p{ordinal}` increments on content change; cross-snapshot references and benchmarks bind `(corpus_sha256, passage_id)`.

## 4. Retrieval Methods & Evidence-Grounded Interaction
- **Implemented Keyword Baselines (Dec 18 Milestone)**: Passage-level + title-level BM25 (positive small-N IDF) and scikit-learn TF-IDF (`method ∈ {bm25, tfidf}`; unsupported methods strictly rejected with HTTP 400), phrase proximity boost, explicit topic/month filtering, and within-match recency adjustment anchored to corpus cutoff date.
- **Planned Semantic & Hybrid Retrieval (Dec 25 Milestone)**: Standalone article-level BM25 vs. passage-level BM25, local lightweight English sentence embeddings + exact cosine similarity (NumPy), and Reciprocal Rank Fusion (RRF), evaluated on an independently held-out query set.
- **Evidence-Grounded Ask & Graceful Degradation**: Deterministic Python citation validator; full offline operation without an LLM API key (fixed stubbed responses used strictly for UI click-to-passage verification, never for answer quality evaluation).

## 5. User Interface & Visualization
- Unified four-view web interface (`Search + Topic Atlas`, `Explore Overview`, `Search Lab`, `Data & Batch HTML Import`) sharing a single `QueryContext` and fixed-focus `Evidence Reader`.
- Zero external CDN dependencies; responsive desktop & mobile (390px) layouts; full keyboard navigation and `prefers-reduced-motion` support.

## 6. Independent Evaluation & Failure Analysis *(To Be Populated by Dec 25)*
- **Research Question**: Does semantic/hybrid retrieval improve paraphrase queries without degrading exact proper-noun/entity queries, and does passage-level indexing improve evidence localization?
- **Experimental Matrix**: E1 (TF-IDF) vs. E2 (BM25 article) vs. E3 (BM25 passage) vs. E4 (Dense Embedding) vs. E5 (Hybrid RRF).
- **Metrics**: Article-level `Hit@3 (hits/total)`, `nDCG@5`; Evidence-level passage support accuracy and `"right article, wrong passage"` count; unanswerable rejection rate; P50/P95 latency.
- **Case Studies**: At least one improvement case, one regression/tie case, and failure-chain diagnosis.

## 7. Limitations & Future Work
- Corpus temporal coverage bounds, rule-based topic/keyword taxonomy limitations, and deferred extensions (entity-relation graphs, cross-lingual retrieval, cloud deployment).

## 8. Individual Contributions, Acknowledgments & References
- *(Record factual individual contributions, external/AI assistance disclosures, and open-source licenses prior to submission.)*
