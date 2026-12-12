# SCUT Insight · 12/25 Independent Retrieval Benchmark (Protocol v1)

This directory implements the reproducible, strictly offline E1–E5 retrieval evaluation harness defined by the Dec 25 public contract (`protocol_version = "scut-eval-v1"`).

> **Important Separation Policy**
> - `benchmarks/dev/` is a **public development set** for sanity-checking code, edge cases, and failure modes.
> - Independent holdout queries and labels are held separately by the independent evaluator and run in an isolated checkout.
> - `benchmarks/latest_report.json` is intentionally **not** populated from dev-set runs; `/api/lab/report` continues to return `available=false` until real holdout results are produced and signed off.

## 1. Bound Frozen Corpus Baseline

| Field | Bound Value |
|---|---|
| Data baseline commit | `e61e2aac4f610240376cf88762e78bec7d9b72b6` (`v0.1.2-dec18-rc3`) |
| `corpus_version` | `scut-2026-12-10-v2` |
| `parser_version` | `bs4-scut-v1.1` |
| Counts | 60 articles, 195 passages (`2026-05-27` .. `2026-12-04`) |
| Canonical `corpus_sha256` | `9c5ca3460d7c4b51fbe203d63d024189d9b7412d3741d857903ac1c855f6b6e9` |
| `data/samples/corpus_frozen.json` SHA-256 | `fff239381ae13c72462358e88d12c9aa78f6458475f4a70dfdca759c36292d8e` |
| `data/processed/scut_insight.db` SHA-256 | `9213ed58b1a03b534d2adf133ff9c203b93a46ac78e8372e43b0e8daeaa82634` |

`benchmarks/run_eval.py` verifies the input file SHA-256 (for `.json`), internal `corpus_version`, article/passage counts, and recomputed canonical `corpus_sha256` at startup. Both `.json` (primary) and `.db` (exported via `CorpusStore.export_corpus_payload()` and re-hashed) are supported.

## 2. Locked Dependencies & Offline Model Preparation

Keep `requirements.txt` lightweight for Dec 18 demos. For Dec 25 E1–E5 benchmarking, install CPU-only PyTorch and `requirements-bench.txt` pinned with the exact Linux CPU reference constraints (`constraints-bench-linux-cpu.txt`, preventing drift in packages such as `scikit-learn` or `huggingface-hub`):

```bash
# 1) Install CPU-only PyTorch + exact reference constraints (Linux x86_64 CPU, Python 3.12)
python -m pip install --extra-index-url https://download.pytorch.org/whl/cpu \
  -r requirements-bench.txt -c constraints-bench-linux-cpu.txt
python -m pip install --no-deps -e .

# (Fallback for non-Linux platforms where +cpu wheel tags differ: install CPU torch first, then requirements-bench.txt)
# python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.15.0
# python -m pip install -r requirements-bench.txt

# 2) Pre-download pinned intfloat/multilingual-e5-small snapshot (online step, once per machine)
python benchmarks/run_eval.py prepare-model --config benchmarks/config.v1.json
```

The model is pinned to HuggingFace revision `614241f622f53c4eeff9890bdc4f31cfecc418b3` and downloaded by default to:

```text
~/.cache/scut_insight/models/multilingual-e5-small-614241f622f5
```

You may override the model location via `--model-dir <path>` or environment variable `SCUT_EVAL_MODEL_DIR`. During `rank`, `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`, and `local_files_only=True` are strictly enforced, and `config.json`, `model.safetensors`, `tokenizer.json`, `tokenizer_config.json`, `sentencepiece.bpe.model`, and `special_tokens_map.json` are SHA-256 verified against `benchmarks/config.v1.json`. Missing or corrupted local model files fail immediately with a non-zero exit code.

During `score`, `predictions.jsonl` is verified against `metadata.json["predictions_sha256"]` before any scoring runs, and the frozen corpus MUST be located and verified (automatically via `metadata.json["corpus_path"]` or explicitly via `--corpus <path>` when scoring a run copied across machines). Missing/mismatched digests or unresolvable corpus paths exit non-zero without publishing any score artifacts.

## 3. Strictly Offline Reproduction Commands

### Public Development Set (`benchmarks/dev/`)

```bash
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
python benchmarks/run_eval.py rank \
  --corpus data/samples/corpus_frozen.json \
  --queries benchmarks/dev/queries.jsonl \
  --config benchmarks/config.v1.json \
  --out runs/dev

python benchmarks/run_eval.py score \
  --run runs/dev \
  --qrels benchmarks/dev/qrels.jsonl \
  --out runs/dev/score
```

### Independent Holdout Set (Independent evaluator)

```bash
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
python benchmarks/run_eval.py rank \
  --corpus data/samples/corpus_frozen.json \
  --queries /path/to/holdout/queries.jsonl \
  --config benchmarks/config.v1.json \
  --out runs/holdout

python benchmarks/run_eval.py score \
  --run runs/holdout \
  --qrels /path/to/holdout/qrels.jsonl \
  --out runs/holdout/score
```

Both `rank` and `score` write to a sibling staging directory and atomically publish only after full integrity validation passes. Any schema error, unknown filter/topic/method, invalid/reversed date range, hash mismatch, `NaN`/`Inf`, cross-article `passage_id`, non-verbatim `quote`, or incomplete run exits non-zero without publishing partial artifacts.

## 4. Frozen Main Experiment Protocol (`benchmarks/config.v1.json`)

- **Shared Rules**: Body passages only (`"\n\n".join` by `ordinal`); no title weighting, no `QUERY_EXPAND`, no recency boost. Lexical methods reuse `scut_insight.retrieval.tokenize` verbatim (pure Chinese queries yield 0 lexical tokens and return `status="empty"`, `abstained=true`). Corpus indices and passage embeddings are pre-built across all 60 articles / 195 passages; per-query filters (`topic`, inclusive `date_from`/`date_to` on `publication_date`) select eligible candidates prior to ranking. Top `min(10, eligible_ranked)` returned; ties break by `article_id` ASC and `ordinal` ASC.
- **E1 (Article TF-IDF)**: Unigram, `min_df=1`, `smooth_idf=True`, raw TF (`sublinear_tf=False`), L2 norm, cosine similarity (`linear_kernel`); evidence selected from E3's top passage in the article.
- **E2 (Article BM25)**: Same concatenated body text, `k1=1.2`, `b=0.75`, `IDF = ln(1 + (N - df + 0.5)/(df + 0.5))`, distinct query terms counted once; evidence from E3's top passage.
- **E3 (Passage BM25)**: Same BM25 formula independently over all 195 passages; article score = max positive passage score.
- **E4 (Local Multilingual Embedding)**: `intfloat/multilingual-e5-small` (`614241f622f53c4eeff9890bdc4f31cfecc418b3`), prefixes `"query: "` / `"passage: "`, right-truncate 512 tokens, `eval()`, attention-mask mean pooling, `float32`, L2 norm, exact dot-product cosine; article score = max passage cosine.
- **E5 (Hybrid RRF)**: Fuses full eligible ranked article lists from E3 and E4 *before* Top-10 truncation with `k=60` and equal weights `1.0` (`sum(1/(60+rank))`, absent channel contributes `0`). Intra-article passage evidence is fused with the same RRF formula (or falls back to the single available channel).
- **Fixed Evidence Policy (`first_sentence`)**: Verbatim prefix up to the first `.`/`?`/`!` followed by whitespace or end-of-passage (retaining immediately following closing quotes); full passage if no terminal punctuation exists. Known limitation: abbreviations like `U.S.` followed by a space split early (explicitly exercised by `dev-exact-usnews-subjects` in `benchmarks/dev/`).
- **Abstention Policy (`empty_only`)**: `abstained = (len(results) == 0)`. Unanswerable queries report both abstention count and false-candidate rate (`not abstained`).
- **Latency Protocol**: Serial single-machine execution; index/embedding build time recorded separately in `metadata.json`; 2 warmup rounds + 5 timed repeats per `(query, method)` using `time.perf_counter()` with query/embedding caching disabled (E5 times both E3 and E4 online computation). Per-query median followed by linear-interpolation (`linear_type7`) P50/P95 across queries.

## 5. Outputs

- **`rank` (`--out <run_dir>`)**:
  - `predictions.jsonl`: Sorted by `(query_id, E1..E5)`, exact `5 * N` rows in full mode, unrounded floats.
  - `metadata.json`: Protocol/config snapshots, script & data baseline commits, SHA-256 digests of corpus/config/queries/predictions/model files, package versions, CPU/thread counts, `truncated_passage_count`, and cold-start/index build timings.
- **`score` (`--out <score_dir>`)**:
  - `scores.jsonl`: Sorted by `(query_id, E1..E5)` with `article_hit_at_3`, `ndcg_at_5`, `evidence_supported`, `article_hit_evidence_miss`, `unanswerable_false_answer` (`null` where undefined).
  - `summary.json` & `summary.md`: Overall micro-averages (with exact numerators/denominators), per-stratum (`exact`/`paraphrase`/`time`/`unanswerable`) and per-language (`en`/`zh`) breakdowns, P50/P95 latencies, and automatic improvement vs. regression/tie case studies.
  - `metadata.json`: Score provenance including `qrels_sha256` and output file SHA-256 digests.
