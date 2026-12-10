"""FastAPI backend for SCUT Insight serving /api/* and static frontend/."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .ask import answer_query
from .config import BENCHMARKS_DIR, DEEPSEEK_API_KEY, DEFAULT_DB_PATH, FRONTEND_DIR
from .importer import ImportManager, UploadedFileItem
from .retrieval import SearchEngine
from .storage import CorpusStore


class AskRequest(BaseModel):
    q: str
    topic: str | None = None
    month: str | None = None
    stub_cited: bool = False


def create_app(
    db_path: Path | str = DEFAULT_DB_PATH,
    frontend_dir: Path | str = FRONTEND_DIR,
    import_step_delay: float = 0.08,
    now_fn: Callable[[], datetime] | None = None,
) -> FastAPI:
    app = FastAPI(
        title="SCUT Insight API",
        version="0.1.0",
        description="Python backend for SCUT English News retrieval, evidence verification, and HTML batch import.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    store = CorpusStore(db_path=db_path)
    manifest = store.get_active_manifest()
    engine = SearchEngine(store.list_articles(), corpus_version=manifest["corpus_version"])
    importer = ImportManager(now_fn=now_fn)

    app.state.store = store
    app.state.engine = engine
    app.state.importer = importer

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "article_count": len(engine.articles)}

    @app.get("/api/status")
    def status() -> dict[str, Any]:
        m = store.get_active_manifest()
        return {
            **m,
            "llm_available": bool(DEEPSEEK_API_KEY),
            "recent_ingests": store.get_recent_ingest_logs(limit=5),
        }

    @app.get("/api/corpus")
    def get_corpus() -> JSONResponse:
        payload = store.export_corpus_payload()
        # Starlette JSONResponse automatically computes exact UTF-8 Content-Length
        return JSONResponse(content=payload)

    @app.get("/api/search")
    def search_articles(
        q: str = Query(default=""),
        topic: str | None = Query(default=None),
        month: str | None = Query(default=None),
        title_weight: float = Query(default=0.3, ge=0.0, le=1.0),
        method: str = Query(default="bm25"),
        top_k: int | None = Query(default=None, ge=1, le=200),
    ) -> dict[str, Any]:
        try:
            return engine.search(
                q,
                topic=topic or None,
                month=month or None,
                title_weight=title_weight,
                method=method,
                top_k=top_k,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/ask")
    def ask_articles(
        req: AskRequest,
        mock_ask: int = Query(default=0),
    ) -> dict[str, Any]:
        return answer_query(
            engine,
            q=req.q,
            topic=req.topic or None,
            month=req.month or None,
            stub_cited=bool(req.stub_cited or mock_ask == 1),
        )

    @app.post("/api/import")
    async def upload_import_batch(
        files: list[UploadFile] = File(...),
    ) -> dict[str, Any]:
        if not files:
            raise HTTPException(status_code=400, detail="请至少选择一个 HTML 文件")
        items: list[UploadedFileItem] = []
        for f in files:
            data = await f.read()
            items.append(UploadedFileItem(filename=f.filename or "upload.html", content_bytes=data))
        batch_id = importer.start_batch(
            items, store, engine, step_delay=import_step_delay
        )
        return {"batch_id": batch_id, "submitted": len(items)}

    @app.get("/api/import/{batch_id}/events")
    async def import_events(batch_id: str) -> StreamingResponse:
        if not importer.has_batch(batch_id):
            raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
        return StreamingResponse(
            importer.stream_events(batch_id),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/articles/{article_id}/raw")
    def get_article_raw(article_id: str) -> dict[str, Any]:
        art = store.get_article(article_id)
        if not art:
            raise HTTPException(status_code=404, detail="Article not found")
        snap = store.get_raw_snapshot(article_id)
        raw_html = snap["raw_html"] if snap else ""
        return {
            "article_id": art.article_id,
            "title": art.title,
            "publication_date": art.publication_date,
            "publication_date_raw": art.publication_date_raw,
            "date_source": art.date_source,
            "source_url": art.source_url,
            "parser_version": art.parser_version,
            "raw_html_length": len(raw_html),
            "raw_html_excerpt": raw_html[:3500],
            "passages": [p.to_api_dict() for p in art.passages],
        }

    @app.get("/api/lab/report")
    def get_lab_report() -> dict[str, Any]:
        report_file = BENCHMARKS_DIR / "latest_report.json"
        if report_file.exists():
            return json.loads(report_file.read_text(encoding="utf-8"))
        return {
            "available": False,
            "message": "独立留出集实验报告尚未生成（计划于 12 月 25 日总审前由基准脚本产出并由 Codex 独立复跑）。",
        }

    fdir = Path(frontend_dir)
    if fdir.exists():
        app.mount("/", StaticFiles(directory=str(fdir), html=True), name="frontend")

    return app


app = create_app()
