# SCUT Insight: A Python-Based News Information Retrieval and Evidence-Grounded Reading System

> **Report Skeleton (Dec 18 Milestone Draft)** — All quantitative evaluation numbers in Section 6 will be populated exclusively from frozen benchmark runs executed by `benchmarks/run_eval.py` and independently reproduced by Codex prior to Dec 25.

## 1. Abstract & Introduction
- **Motivation**: Large Language Models (LLMs) excel at natural language understanding, yet rely on static training snapshots that become outdated for campus-level news and recent research achievements.
- **Objective**: Build an end-to-end, offline-capable Python information processing system for South China University of Technology (SCUT) English News (`https://www.scut.edu.cn/en/Newsw/list.htm`) that supports natural-language queries, ranks relevant articles, highlights verifiable supporting English sentences, and links directly back to the official webpage.

## 2. Requirements & Real SCUT Dataset
- **Target Source & Compliance**: `robots.txt` verification (`Disallow: /previous/, /2011/, /2014/`; `/en/Newsw/` permitted), polite single-threaded sequential fetching (1.2s–1.5s delay), immediate halt on HTTP 403/429, and local HTML file import fallback.
- **Frozen Corpus Summary (`scut-2026-12-10-v1`)**:
  - **60 real SCUT English News articles**, **194 cleaned passages**, spanning **2026-05-27 to 2026-12-04** (`0` missing publication dates, `0` missing URLs, `0` fetch failures).
  - **Primary Topic Distribution (rule-based)**: Research (`科研进展`) 31, International Cooperation (`国际合作`) 16, Education & Talent (`人才培养`) 9, Campus Events (`校园活动`) 4.

## 3. System Architecture & Python Implementation
- **Modular Monolith**: `collector.py` → `cleaner.py` → `storage.py` (SQLite) → `retrieval.py` (BM25 / TF-IDF / Semantic) → `ask.py` → `importer.py` (SSE) → `app.py` (FastAPI) & `cli.py`.
- **Key Engineering Challenges & Solutions**:
  1. *Legacy TLS Handshake Failure (`SSLV3_ALERT_HANDSHAKE_FAILURE`)*: Solved via custom `LegacyTLSAdapter` (`DEFAULT:@SECLEVEL=1`) while keeping certificate verification enabled.
  2. *HTML Boilerplate Leakage (BeautifulSoup vs. Trafilatura)*: Quantitative comparison across all 60 frozen SCUT articles showed `Trafilatura` extracted 560 lines containing **360 campus-footer boilerplate lines** (6 lines leaked per article, 64.3% pollution), whereas targeted `BeautifulSoup` extraction on `.wp_articlecontent` yielded **194 clean passages with 0 footer leaks** while preserving Unicode symbols such as `CO₂`.
  3. *Chinese Month Dates on English List Pages*: SCUT detail pages omit publication dates while list pages encode them in Chinese months (e.g., `十二月 04, 2026`); resolved via dual Chinese/English/ISO parser without ever fabricating dates from fetch timestamps.
  4. *Version-Safe Passage IDs*: `{article_id}-v{body_version}-p{ordinal}` prevents stale citations when article text changes.

## 4. Retrieval Methods & Evidence-Grounded Interaction
- **Keyword Baselines**: Passage-level + title-level BM25 (with positive small-N IDF) and scikit-learn TF-IDF, phrase proximity boost, explicit topic/month filtering, and within-match recency adjustment anchored to corpus cutoff date.
- **Semantic & Hybrid Retrieval (Dec 25 Experiment)**: Local lightweight English sentence embeddings + exact cosine similarity (NumPy) + Reciprocal Rank Fusion (RRF).
- **Evidence-Grounded Ask & Graceful Degradation**: Deterministic Python citation validator; full offline operation without an LLM API key.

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
