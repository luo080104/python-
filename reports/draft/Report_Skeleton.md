> Historical outline. See [the 2.0 results](../course/Results.md) for the current checks.

# SCUT Insight: A Python-Based News Information Retrieval and Evidence-Grounded Reading System

This candidate report describes the deployed lexical search and the separate offline evaluation on a public development set. Independent holdout results and final contributor acknowledgments are pending.

## 1. Abstract & Introduction
A campus reader may find a relevant article and still have to scan several paragraphs for a name or date. SCUT Insight stores article text together with stable passage identifiers so the reader can inspect a retrieved sentence, expand its context and open the official source. We ask how often the first excerpt answers the question after the system has located a relevant article. Our public development run includes a case where all five methods found the relevant passage but returned only the abbreviation “The U.S.” as evidence.

## 2. Requirements & Real SCUT Dataset
- **Target Source & Compliance**: `robots.txt` verification (`Disallow: /previous/, /2011/, /2014/`; `/en/Newsw/` permitted), polite single-threaded sequential fetching (1.2s–1.5s delay), immediate halt on HTTP 403/429, and local HTML file import fallback.
- **Frozen Corpus Summary (`scut-2026-12-10-v2`, parser `bs4-scut-v1.1`)**:
  - **60 real SCUT English News articles**, **195 cleaned passages**, spanning **2026-05-27 to 2026-12-04** (`0` missing publication dates, `0` missing URLs, `0` fetch failures; exact `corpus_sha256` recorded in `data/samples/manifest.json`).
  - **Primary Topic Distribution (rule-based)**: Research (`科研进展`) 31, International Cooperation (`国际合作`) 16, Education & Talent (`人才培养`) 9, Campus Events (`校园活动`) 4.

## 3. System Architecture & Python Implementation
- **Modular Monolith**: `collector.py` → `cleaner.py` → `storage.py` (SQLite) → `retrieval.py` (live methods: `bm25`, `tfidf`) → `ask.py` → `importer.py` (decoupled background jobs + replayable SSE) → `app.py` (FastAPI) & `cli.py`.
- **Key Engineering Challenges & Solutions**:
  1. *Legacy TLS Handshake Failure (`SSLV3_ALERT_HANDSHAKE_FAILURE`)*: Solved via custom `LegacyTLSAdapter` (`DEFAULT:@SECLEVEL=1`) while keeping certificate verification enabled.
  2. *HTML Boilerplate Leakage (BeautifulSoup vs. Trafilatura)*: Across all 60 frozen SCUT articles, `Trafilatura` output 560 lines containing **360 lines matching campus-footer boilerplate rules** (6 lines per article: campus addresses, phone, admissions email, ICP copyright), whereas targeted `BeautifulSoup` extraction on `.wp_articlecontent` yielded **195 clean paragraphs with 0 boilerplate matches** while preserving Unicode symbols such as `CO₂`. *(Note: units are paragraphs for BS4 and lines for Trafilatura; the count difference reflects boilerplate removal and block granularity, not body recall directly.)*
  3. *Mixed `<div>`/`<p>` DOM & Inline Tag Whitespace (Caught via Independent Review)*: Independent DOM audit of `v1` (`194` passages) revealed that `c640a60252.html` placed its 856-character lead paragraph in a direct `<div>` sibling before `<p>` tags, and 4 articles gained stray spaces around inline `<sup>`/`<i>` tags (e.g., `33 rd`). Upgrading to `bs4-scut-v1.1` (DOM-order leaf-block extraction with raw inline concatenation) restored the lead paragraph (`194 → 195` passages) and eliminated inline spacing artifacts, published as immutable version `scut-2026-12-10-v2`.
  4. *Chinese Month Dates on English List Pages*: SCUT detail pages omit publication dates while list pages encode them in Chinese months (e.g., `十二月 04, 2026`); resolved via Gregorian-calendar-validated Chinese/English/ISO date parsing without ever fabricating dates from fetch timestamps.
  5. *Version-Safe Passage IDs & Corpus Digest*: Within a corpus snapshot, `{article_id}-v{body_version}-p{ordinal}` increments on content change; cross-snapshot references and benchmarks bind `(corpus_sha256, passage_id)`.

## 4. Retrieval Methods & Evidence-Grounded Interaction
- **Implemented Keyword Baselines (Dec 18 Milestone)**: Passage-level + title-level BM25 (positive small-N IDF) and scikit-learn TF-IDF (`method ∈ {bm25, tfidf}`; unsupported methods strictly rejected with HTTP 400), phrase proximity boost, explicit topic/month filtering, and within-match recency adjustment anchored to corpus cutoff date.
- **Offline comparison**. The benchmark fixes article and passage BM25 separately, encodes passages with multilingual-e5-small on CPU, and combines full eligible rankings using reciprocal rank fusion with k=60. These methods run through `benchmarks/run_eval.py`. The website’s interactive title-weight experiment uses lexical retrieval.

- **Evidence-Grounded Ask & Graceful Degradation**: Deterministic Python citation validator; full offline operation without an LLM API key (fixed stubbed responses used strictly for UI click-to-passage verification, never for answer quality evaluation).

## 5. Evidence reading

Pressing the physical search control submits a query to the live API. Article selection opens a shared reader, with a side panel on wide screens and a drawer on phones. The highlighted passage retains its identifier. The reader shows the selected sentence at its original character offsets. Activating that sentence reveals the surrounding text beneath it, keeping the original line anchored. A link opens the source in a separate tab. The live reader handles common abbreviations; the benchmark uses its original frozen first-sentence rule.

For the public Bari example, the June 17 announcement names both universities and says the inauguration was scheduled for October. An adequate excerpt must convey both the partners and the planned status. A headline about collaboration alone cannot support both facts. The no-key Ask view makes related quotations available for inspection.

## 6. Public development experiment

The frozen input contains 13 answerable questions and three unanswerable questions. A hit requires a relevant article among the first three. The evidence score uses the first displayed excerpt of the highest-ranked relevant article in that set. We also score article ranking with graded nDCG@5. Timings below are the median and 95th percentile across per-query medians reported in the original CPU run.

| Method | Article Hit@3 | nDCG@5 | Evidence supported | P50 / P95 (ms) |
|---|---:|---:|---:|---:|
| Article TF-IDF | 12/13 | 0.8947 | 7/13 | 2.11 / 2.64 |
| Article BM25 | 12/13 | 0.9231 | 7/13 | 0.35 / 0.46 |
| Passage BM25 | 12/13 | 0.9231 | 7/13 | 0.57 / 0.85 |
| Local multilingual embedding | 13/13 | 1.0000 | 9/13 | 34.89 / 43.15 |
| Hybrid RRF | 13/13 | 1.0000 | 8/13 | 36.15 / 41.47 |

The embedding model recovered the Chinese choir query for which the English lexical tokenizer produced no terms. The hybrid lost one evidence success relative to the dense model. The lexical and dense channels preferred different paragraphs in this example. The published output selects the earlier background paragraph after fusion. A reconstructed rank tie is consistent with that outcome. The archived predictions do not expose the complete dense passage ranking. This single changed outcome accounts for the entire difference in evidence support.

All five methods returned candidates for each of the three unanswerable queries. This measures retrieval under the empty-only abstention policy. The experiment did not measure generated answers. The original predictions, individual scores and reference timings are in [the public run](../../runs/dev/score/summary.md).

### Live reader on public development questions

At both 1440 and 390 pixels, R7 returned a relevant article in the first three results for all 13 answerable questions. The three readers collectively displayed an accepted set of quotations in 13 cases, up from 10 in R6. The object of a question now receives extra weight when choosing sentences. This recovered the microscopy method and the university president without changing article rankings. Chinese campus arts terms recovered the choir story. All three cases informed development. This check uses the full sentence in each opened reader and differs from the frozen single-result evidence rule.

The API audit matched 395 of 395 returned excerpts to their source ranges. Search still offered candidates for three unanswerable questions. The fixed Ask mode reported insufficient evidence on all three. These observations cover the deterministic interface only.

## 7. Limits and independent evaluation

The answerable set includes only one Chinese question. Changes of one question move overall evidence support by 7.7 percentage points. The sentence budget, the paragraph selected and the annotation all affect the evidence score. The reader’s expanded context and interactive title weighting are outside the frozen benchmark. Final evaluation requires independently reviewed questions and frozen labels before ranking and scoring. Record those results separately when available.

## 8. Individual Contributions, Acknowledgments & References
- *(Record factual individual contributions, external/AI assistance disclosures, and open-source licenses prior to submission.)*
