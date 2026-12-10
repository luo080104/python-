"""Real multipart HTML batch importer with decoupled background execution and replayable SSE.

Fixes S3:
- Batch processing runs in an independent background `asyncio.Task` started on `POST /api/import`,
  completely decoupled from any client SSE connection lifetime.
- Per-item manifest version includes full `batch_id` + monotonic sequence (`-f{index+1:03d}`),
  eliminating same-second version collisions when importing multiple valid HTML files together.
- Background task handles per-item and unexpected exceptions cleanly and guarantees a terminal
  `done` event is always emitted so SSE observers never hang.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator, Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from .cleaner import parse_article_html
from .retrieval import SearchEngine
from .storage import CorpusStore


@dataclass
class UploadedFileItem:
    filename: str
    content_bytes: bytes


@dataclass
class BatchJob:
    batch_id: str
    items: list[UploadedFileItem]
    events: list[dict[str, Any]] = field(default_factory=list)
    done: bool = False
    notify: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[None] | None = None

    def emit(self, payload: dict[str, Any]) -> None:
        self.events.append(payload)
        if payload.get("stage") == "done":
            self.done = True
        self.notify.set()
        self.notify = asyncio.Event()


class ImportManager:
    """Manages background HTML import jobs with replayable SSE observation."""

    def __init__(
        self,
        max_retained_batches: int = 50,
        now_fn: Callable[[], datetime] | None = None,
    ) -> None:
        self._batches: dict[str, BatchJob] = {}
        self._max_retained = max_retained_batches
        self._now: Callable[[], datetime] = now_fn or (lambda: datetime.now(timezone.utc))
        self._seq = 0

    def has_batch(self, batch_id: str) -> bool:
        return batch_id in self._batches

    def get_batch(self, batch_id: str) -> BatchJob | None:
        return self._batches.get(batch_id)

    def _next_version(self, batch_id: str, item_index: int) -> str:
        """Generate a collision-free per-item corpus version even within the same clock second."""
        self._seq += 1
        ts = self._now().strftime("%Y-%m-%d-%H%M%S")
        return f"local-{ts}-{batch_id}-f{item_index + 1:03d}-s{self._seq:04d}"

    def start_batch(
        self,
        items: list[UploadedFileItem],
        store: CorpusStore,
        engine: SearchEngine,
        *,
        step_delay: float = 0.08,
    ) -> str:
        """Register a batch and immediately launch its decoupled background task."""
        batch_id = uuid.uuid4().hex[:12]
        job = BatchJob(batch_id=batch_id, items=items)
        self._batches[batch_id] = job

        if len(self._batches) > self._max_retained:
            for old_id in list(self._batches.keys()):
                if old_id != batch_id and self._batches[old_id].done:
                    self._batches.pop(old_id, None)
                if len(self._batches) <= self._max_retained:
                    break

        job.task = asyncio.create_task(
            self._run_job(job, store, engine, step_delay=step_delay)
        )
        return batch_id

    async def _run_job(
        self,
        job: BatchJob,
        store: CorpusStore,
        engine: SearchEngine,
        *,
        step_delay: float,
    ) -> None:
        failed: list[dict[str, str]] = []
        searchable_count = 0
        now_iso = self._now().isoformat()

        try:
            for index, item in enumerate(job.items):
                fname = item.filename or f"file_{index + 1}.html"
                job.emit({"file": fname, "index": index, "stage": "received"})
                if step_delay:
                    await asyncio.sleep(step_delay)

                try:
                    html = item.content_bytes.decode("utf-8")
                except UnicodeDecodeError:
                    try:
                        html = item.content_bytes.decode("gb18030")
                    except UnicodeDecodeError:
                        reason = "文件编码无法识别（非 UTF-8 / GB18030 文本）"
                        failed.append({"file": fname, "reason": reason})
                        job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                        continue

                job.emit({"file": fname, "index": index, "stage": "parsed"})
                if step_delay:
                    await asyncio.sleep(step_delay)

                try:
                    article = parse_article_html(html, fetched_at=now_iso)
                except ValueError as exc:
                    reason = str(exc)
                    failed.append({"file": fname, "reason": reason})
                    job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue
                except Exception as exc:
                    reason = f"HTML 解析失败：{type(exc).__name__}"
                    failed.append({"file": fname, "reason": reason})
                    job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue

                job.emit({"file": fname, "index": index, "stage": "cleaned"})
                if step_delay:
                    await asyncio.sleep(step_delay)

                try:
                    saved, _action = store.upsert_article(
                        article, raw_html=html, reject_duplicate=True
                    )
                except ValueError as exc:
                    reason = str(exc)
                    failed.append({"file": fname, "reason": reason})
                    job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue
                except Exception as exc:
                    reason = f"入库失败：{type(exc).__name__}"
                    failed.append({"file": fname, "reason": reason})
                    job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue

                try:
                    all_articles = store.list_articles()
                    version = self._next_version(job.batch_id, index)
                    store.record_manifest(
                        version, notes=f"Updated via batch import {job.batch_id} ({fname})"
                    )
                    engine.build(all_articles, corpus_version=version)
                except Exception as exc:
                    # Keep in-memory search index synchronized with SQLite even on manifest error
                    all_articles = store.list_articles()
                    engine.build(all_articles)
                    reason = f"索引更新失败：{type(exc).__name__}: {exc}"
                    failed.append({"file": fname, "reason": reason})
                    job.emit({"file": fname, "index": index, "stage": "failed", "reason": reason})
                    continue

                job.emit({"file": fname, "index": index, "stage": "indexed"})
                if step_delay:
                    await asyncio.sleep(step_delay)

                searchable_count += 1
                job.emit(
                    {
                        "file": fname,
                        "index": index,
                        "stage": "searchable",
                        "article_id": saved.article_id,
                    }
                )
                if step_delay:
                    await asyncio.sleep(step_delay)
        except Exception as exc:
            # Unexpected fatal error: record so summary reflects the error cleanly
            failed.append({"file": "<batch>", "reason": f"批处理异常：{type(exc).__name__}: {exc}"})
        finally:
            try:
                store.log_ingest(
                    source="web_batch_import",
                    submitted=len(job.items),
                    searchable=searchable_count,
                    failed=failed,
                )
            except Exception:
                pass
            if not job.done:
                summary = {
                    "submitted": len(job.items),
                    "searchable": searchable_count,
                    "failed": failed,
                }
                job.emit({"stage": "done", "summary": summary})

    async def stream_events(self, batch_id: str) -> AsyncGenerator[str, None]:
        """Pure SSE observer: replays all past events and tails live updates until `done`."""
        job = self._batches.get(batch_id)
        if job is None:
            return

        cursor = 0
        while True:
            while cursor < len(job.events):
                ev = job.events[cursor]
                cursor += 1
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
                if ev.get("stage") == "done":
                    return
            if job.done and cursor >= len(job.events):
                return
            waiter = job.notify
            await waiter.wait()
