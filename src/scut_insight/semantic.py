"""Opt-in local multilingual search. This does not change the E1–E5 evaluation."""

from __future__ import annotations

import hashlib
import logging
import time
from pathlib import Path

import numpy as np

from .excerpts import sentence_spans

REPO = "Xenova/multilingual-e5-small"
REV = "761b726dd34fb83930e26aab4e9ac3899aa1fa78"
FILES = {
    "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
    "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
}


def check(path, digest):
    with path.open("rb") as handle:
        sha = hashlib.sha256()
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            sha.update(chunk)
    if sha.hexdigest() != digest:
        raise ValueError(f"Checksum mismatch for {path.name}")


def download(folder):
    import requests

    folder.mkdir(parents=True, exist_ok=True)
    for name, digest in FILES.items():
        path = folder / Path(name).name
        if path.exists():
            check(path, digest)
            continue
        temp = path.with_suffix(".part")
        with requests.get(
            f"https://huggingface.co/{REPO}/resolve/{REV}/{name}",
            stream=True,
            timeout=90,
        ) as response:
            response.raise_for_status()
            with temp.open("wb") as out:
                for part in response.iter_content(1024 * 1024):
                    out.write(part)
        check(temp, digest)
        temp.replace(path)


class Semantic:
    def __init__(self, engine, folder):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        for name, digest in FILES.items():
            check(folder / Path(name).name, digest)
        self.version = engine.corpus_version
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        self.model = ort.InferenceSession(
            str(folder / "model_quantized.onnx"),
            opts,
            providers=["CPUExecutionProvider"],
        )
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=512)
        self.tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        self.rows = [
            (a, dict(passage_id=p.passage_id, start=i, end=j, text=p.text[i:j]))
            for a, p in engine.passages
            for i, j in sentence_spans(p.text)
        ]
        self.rows.sort(key=lambda pair: len(pair[1]["text"]))
        self.vectors = np.vstack(
            [
                self.encode(["passage: " + q["text"] for a, q in self.rows[i : i + 12]])
                for i in range(0, len(self.rows), 12)
            ]
        )

    def encode(self, texts):
        batch = self.tokenizer.encode_batch(texts)
        ids = np.array([x.ids for x in batch], dtype=np.int64)
        mask = np.array([x.attention_mask for x in batch], dtype=np.int64)
        inputs = dict(
            input_ids=ids, attention_mask=mask, token_type_ids=np.zeros_like(ids)
        )
        tokens = self.model.run(
            None, {x.name: inputs[x.name] for x in self.model.get_inputs()}
        )[0]
        pooled = (tokens * mask.astype("float32")[:, :, None]).sum(axis=1)
        return pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-9)

    def merge(self, lexical, topic, month):
        # One best source sentence per article. A similarity is not a fact check.
        scores = self.vectors @ self.encode(["query: " + lexical["query"]])[0]
        candidates = {}
        for i in np.argsort(-scores, kind="stable"):
            a, quote = self.rows[i]
            if (topic and topic != a.topic) or (
                month and not (a.publication_date or "").startswith(month)
            ):
                continue
            candidates.setdefault(a.article_id, (float(scores[i]), quote))
            if len(candidates) == 10:
                break
        # Plain RRF can demote a strong exact match below a weak shared term.
        # Retain normalized lexical strength alongside reciprocal rank.
        rows = {
            r["article_id"]: dict(r, score=(1 + 2 * r["score"]) / (60 + r["rank"]))
            for r in lexical["results"]
        }
        for rank, (aid, (sim, quote)) in enumerate(candidates.items(), 1):
            pid = quote["passage_id"]
            row = rows.setdefault(
                aid,
                dict(
                    article_id=aid,
                    score=0,
                    hit=[],
                    evidence=[],
                    title_score=0,
                    body_score=0,
                ),
            )
            row["score"] += 1 / (60 + rank)
            row["similarity"] = round(sim, 6)
            if not row.get("excerpt"):
                row.update(excerpt=quote, best=pid, evidence=[pid])
        results = sorted(rows.values(), key=lambda r: -r["score"])
        for i, row in enumerate(results, 1):
            row.update(rank=i, score=round(row["score"], 7))
        return dict(
            lexical,
            method="hybrid",
            results=results,
            status="ok" if results else "empty",
        )


def load_index(engine, folder):
    if folder:
        try:
            return Semantic(engine, Path(folder))
        except Exception:
            logging.exception(
                "Cannot initialize the optional E5 index. BM25 remains available."
            )
    return None


def hybrid_search(
    engine, index, q, *, topic=None, month=None, title_weight=0.3, top_k=None
):
    start = time.perf_counter()
    result = engine.search(q, topic=topic, month=month, title_weight=title_weight)
    # Unconstrained neighbours may reintroduce excluded years or unrelated
    # totals. Exact, disjunctive and explicitly constrained searches stay lexical.
    constrained = any(k in result["parsed"] for k in ("phrase", "alternatives", "required"))
    if not q.strip() or constrained or not any(c.isalpha() for c in q):
        result["fallback"] = "literal"
    elif not index or index.version != result["corpus_version"]:
        result["fallback"] = "unavailable"
    else:
        try:
            result = index.merge(result, topic, month)
        except Exception:
            logging.exception("E5 search failed. Returning lexical results.")
            result["fallback"] = "unavailable"
    result["results"] = result["results"][:top_k]
    result["latency_ms"] = round(1000 * (time.perf_counter() - start), 2)
    return result


if __name__ == "__main__":
    import sys

    download(Path(sys.argv[1]))
