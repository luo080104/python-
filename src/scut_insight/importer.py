"""Real multipart HTML batch importer with SSE event streaming and immediate index rebuild."""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import datetime, timezone

from .cleaner import parse_article_html
from .retrieval import SearchEngine
from .storage import CorpusStore


@dataclass
class UploadedFileItem:
    filename: str
    content_bytes: bytes


class ImportManager:
    """Manages uploaded HTML batches and streams real parsing/indexing progress via SSE."""

    def __init__(self) -> None:
        self._batches: dict[str, list[UploadedFileItem]] = {}

    def create_batch(self, items: list[UploadedFileItem]) -> str:
        batch_id = uuid.uuid4().hex[:12]
        self._batches[batch_id] = items
        return batch_id

    def has_batch(self, batch_id: str) -> bool:
        return batch_id in self._batches

    async def stream_events(
        self,
        batch_id: str,
        store: CorpusStore,
        engine: SearchEngine,
        *,
        step_delay: float = 0.08,
    ) -> AsyncGenerator[str, None]:
        items = self._batches.pop(batch_id, [])
        failed: list[dict[str, str]] = []
        searchable_count = 0
        now_iso = datetime.now(timezone.utc).isoformat()

        def fmt(payload: dict) -> str:
            return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"

        for index, item in enumerate(items):
            fname = item.filename or f"file_{index + 1}.html"
            yield fmt({"file": fname, "index": index, "stage": "received"})
            if step_delay:
                await asyncio.sleep(step_delay)

            # Decode bytes safely (UTF-8 with GBK/latin-1 fallback)
            try:
                html = item.content_bytes.decode("utf-8")
            except UnicodeDecodeError:
                try:
                    html = item.content_bytes.decode("gb18030")
                except UnicodeDecodeError:
                    reason = "文件编码无法识别（非 UTF-8 / GB18030 文本）"
                    failed.append({"file": fname, "reason": reason})
                    yield fmt({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue

            yield fmt({"file": fname, "index": index, "stage": "parsed"})
            if step_delay:
                await asyncio.sleep(step_delay)

            # Clean & validate HTML
            try:
                article = parse_article_html(html, fetched_at=now_iso)
            except ValueError as exc:
                reason = str(exc)
                failed.append({"file": fname, "reason": reason})
                yield fmt({"file": fname, "index": index, "stage": "failed", "reason": reason})
                continue
            except Exception as exc:
                reason = f"HTML 解析失败：{type(exc).__name__}"
                failed.append({"file": fname, "reason": reason})
                yield fmt({"file": fname, "index": index, "stage": "failed", "reason": reason})
                continue

            yield fmt({"file": fname, "index": index, "stage": "cleaned"})
            if step_delay:
                await asyncio.sleep(step_delay)

            # Persist to SQLite and rebuild live SearchEngine index immediately
            try:
                saved, _action = store.upsert_article(
                    article, raw_html=html, reject_duplicate=True
                )
            except ValueError as exc:
                reason = str(exc)
                failed.append({"file": fname, "reason": reason})
                yield fmt({"file": fname, "index": index, "stage": "failed", "reason": reason})
                continue

            yield fmt({"file": fname, "index": index, "stage": "indexed"})
            if step_delay:
                await asyncio.sleep(step_delay)

            # Rebuild live search engine so newly imported article is immediately searchable
            all_articles = store.list_articles()
            version = f"local-{datetime.now(timezone.utc).strftime('%Y-%m-%d-%H%M%S')}"
            store.record_manifest(version, notes=f"Updated via batch import {batch_id}")
            engine.build(all_articles, corpus_version=version)

            searchable_count += 1
            yield fmt(
                {
                    "file": fname,
                    "index": index,
                    "stage": "searchable",
                    "article_id": saved.article_id,
                }
            )
            if step_delay:
                await asyncio.sleep(step_delay)

        store.log_ingest(
            source="web_batch_import",
            submitted=len(items),
            searchable=searchable_count,
            failed=failed,
        )
        summary = {
            "submitted": len(items),
            "searchable": searchable_count,
            "failed": failed,
        }
        yield fmt({"stage": "done", "summary": summary})
