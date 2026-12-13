"""Contract & integration tests for FastAPI endpoints, Ask citation verification, and real HTML batch import."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
from scut_insight import __version__ as APP_VERSION

from scut_insight.app import create_app
from scut_insight.cleaner import parse_article_html
from scut_insight.storage import CorpusStore


def _build_test_client(tmp_path: Path) -> TestClient:
    db_path = tmp_path / "api_test.db"
    store = CorpusStore(db_path=db_path)
    html1 = """<html><head><title>SCUT Joins the UNU Global AI Network</title></head>
    <body><div class="news_meta">十二月 01, 2026</div>
    <div class="wp_articlecontent">
      <p>On November 25, Professor Zhu Xianlong was elected Co-Chair of the Capacity Development Committee of the UNU Global AI Network.</p>
      <p>SCUT officially joined the UNU Global AI Network in November 2026 to advance artificial intelligence cooperation.</p>
    </div></body></html>"""
    art1 = parse_article_html(
        html1, source_url="https://www.scut.edu.cn/en/2026/1201/c640a61054/page.htm"
    )
    store.upsert_article(art1, raw_html=html1)
    store.record_manifest("test-2026-12-10")

    app = create_app(db_path=db_path, import_step_delay=0.0)
    return TestClient(app)


def test_corpus_search_raw_and_status_contracts(tmp_path: Path):
    client = _build_test_client(tmp_path)

    r_corpus = client.get("/api/corpus")
    assert r_corpus.status_code == 200
    assert int(r_corpus.headers["content-length"]) == len(r_corpus.content)
    body = r_corpus.json()
    assert body["demo"] is False
    assert len(body["articles"]) == 1

    r_search = client.get("/api/search", params={"q": "UNU Global AI Network"})
    assert r_search.status_code == 200
    sdata = r_search.json()
    assert sdata["status"] == "ok"
    assert sdata["results"][0]["article_id"] == "c640a61054"
    assert sdata["results"][0]["best"] is not None

    r_raw = client.get("/api/articles/c640a61054/raw")
    assert r_raw.status_code == 200
    assert "wp_articlecontent" in r_raw.json()["raw_html_excerpt"]


def test_ask_missing_key_and_stub_cited_clickable_contract(tmp_path: Path):
    client = _build_test_client(tmp_path)

    # Default without API key -> missing_api_key with real supporting passages
    r_nokey = client.post("/api/ask", json={"q": "UNU Global AI Network"})
    assert r_nokey.status_code == 200
    d_nokey = r_nokey.json()
    assert d_nokey["status"] == "missing_api_key"
    assert len(d_nokey["evidence"]) >= 1

    # Stubbed cited_answer verification -> claims reference valid article_id & passage_id
    r_stub = client.post("/api/ask", json={"q": "UNU Global AI Network", "stub_cited": True})
    assert r_stub.status_code == 200
    d_stub = r_stub.json()
    assert d_stub["status"] == "cited_answer"
    assert d_stub["stub"] is True
    assert len(d_stub["claims"]) >= 1
    assert d_stub["claims"][0]["citations"][0]["article_id"] == "c640a61054"
    assert d_stub["claims"][0]["passage_ids"][0].startswith("c640a61054-")

    # Unanswerable query -> insufficient_evidence
    r_insuff = client.post("/api/ask", json={"q": "quantum_teleportation_mars_999"})
    assert r_insuff.json()["status"] == "insufficient_evidence"


def test_real_html_batch_import_success_failure_and_immediate_search(tmp_path: Path):
    client = _build_test_client(tmp_path)

    valid_html = """<!doctype html>
    <!-- saved from url=(0055)https://www.scut.edu.cn/en/2026/1209/c640a88888/page.htm -->
    <html><head><title>SCUT Launches Hydrogen Catalysis Center</title></head>
    <body><div class="news_meta">十二月 09, 2026</div>
    <div class="wp_articlecontent">
      <p>South China University of Technology launched a new hydrogen catalysis research center for clean energy transition.</p>
    </div></body></html>""".encode()
    empty_html = b"""<!doctype html><html><head><title>Empty Gallery</title></head>
    <body><div class="wp_articlecontent"><p><img src="x.jpg"></p></div></body></html>"""

    r_up = client.post(
        "/api/import",
        files=[
            ("files", ("hydrogen_news.html", valid_html, "text/html")),
            ("files", ("empty_gallery.html", empty_html, "text/html")),
        ],
    )
    assert r_up.status_code == 200
    batch_id = r_up.json()["batch_id"]

    r_sse = client.get(f"/api/import/{batch_id}/events")
    assert r_sse.status_code == 200
    events = [
        json.loads(line.removeprefix("data: "))
        for line in r_sse.text.splitlines()
        if line.startswith("data: ")
    ]

    assert any(e.get("stage") == "searchable" and e.get("article_id") == "c640a88888" for e in events)
    assert any(e.get("stage") == "failed" and "正文为空" in e.get("reason", "") for e in events)
    done_ev = [e for e in events if e.get("stage") == "done"][-1]
    assert done_ev["summary"]["submitted"] == 2
    assert done_ev["summary"]["searchable"] == 1
    assert len(done_ev["summary"]["failed"]) == 1

    # Immediately searchable after import without restarting server
    r_find = client.get("/api/search", params={"q": "hydrogen catalysis"})
    assert r_find.status_code == 200
    found = r_find.json()
    assert found["status"] == "ok"
    assert found["results"][0]["article_id"] == "c640a88888"


def test_unsupported_search_method_returns_400_s4(tmp_path: Path):
    client = _build_test_client(tmp_path)
    r = client.get("/api/search", params={"q": "UNU", "method": "dense"})
    assert r.status_code == 400
    assert "Unsupported retrieval method" in r.json()["detail"]


def test_sse_disconnect_after_indexed_stays_consistent_and_replayable_s3(tmp_path: Path):
    db_path = tmp_path / "disconnect_test.db"
    store = CorpusStore(db_path=db_path)
    store.record_manifest("base-v1")
    app = create_app(db_path=db_path, import_step_delay=0.05)

    html = b"""<!doctype html><html><head><title>Auditmarigold Robotics Release</title></head>
    <body><div class="wp_articlecontent">
      <p>Engineers demonstrated the Auditmarigold autonomous crawler on the SCUT campus.</p>
    </div></body></html>"""

    with TestClient(app) as client:
        r_up = client.post(
            "/api/import",
            files=[("files", ("auditmarigold.html", html, "text/html"))],
        )
        assert r_up.status_code == 200
        batch_id = r_up.json()["batch_id"]

        # Simulate client disconnecting right after seeing `indexed`
        seen_stages = []
        with client.stream("GET", f"/api/import/{batch_id}/events") as resp:
            assert resp.status_code == 200
            for line in resp.iter_lines():
                if line.startswith("data: "):
                    ev = json.loads(line.removeprefix("data: "))
                    seen_stages.append(ev.get("stage"))
                    if ev.get("stage") == "indexed":
                        break

        assert "indexed" in seen_stages

        # Reconnecting to the same batch_id must NOT 404 — it replays all events through `done`
        r_replay = client.get(f"/api/import/{batch_id}/events")
        assert r_replay.status_code == 200
        replay_events = [
            json.loads(line.removeprefix("data: "))
            for line in r_replay.text.splitlines()
            if line.startswith("data: ")
        ]
        assert any(e.get("stage") == "searchable" for e in replay_events)
        assert any(e.get("stage") == "done" for e in replay_events)

        # Both /api/corpus and /api/search must agree the article is indexed & searchable
        corpus_ids = [a["article_id"] for a in client.get("/api/corpus").json()["articles"]]
        search_res = client.get("/api/search", params={"q": "Auditmarigold"}).json()
        assert len(corpus_ids) == 1
        assert search_res["status"] == "ok"
        assert search_res["results"][0]["article_id"] == corpus_ids[0]


def test_same_second_four_valid_html_import_no_collision_and_all_searchable_s3(tmp_path: Path):
    from datetime import datetime, timezone

    db_path = tmp_path / "same_second_4.db"
    store = CorpusStore(db_path=db_path)
    store.record_manifest("base-v1")

    # Controlled frozen clock guarantees all 4 files execute within the exact same second
    fixed_clock = lambda: datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc)  # noqa: E731
    app = create_app(db_path=db_path, import_step_delay=0.0, now_fn=fixed_clock)

    specs = [
        ("doc1.html", "c640a91001", "Cobaltalpha Energy Study", "SCUT unveiled the Cobaltalpha clean storage prototype."),
        ("doc2.html", "c640a91002", "Zirconbeta Robotics Forum", "Researchers tested the Zirconbeta cable inspection robot."),
        ("doc3.html", "c640a91003", "Xenongamma Ocean Survey", "Marine teams collected Xenongamma aerosol samples."),
        ("doc4.html", "c640a91004", "Quartzdelta AI Partnership", "Global partners launched the Quartzdelta AI network."),
    ]
    files = []
    for fname, aid, title, body in specs:
        url = f"https://www.scut.edu.cn/en/2026/1210/{aid}/page.htm"
        html = (
            f"<!doctype html><!-- saved from url=({len(url):04d}){url} -->"
            f"<html><head><title>{title}</title></head>"
            f"<body><div class='wp_articlecontent'><p>{body}</p></div></body></html>"
        ).encode()
        files.append(("files", (fname, html, "text/html")))

    with TestClient(app) as client:
        r_up = client.post("/api/import", files=files)
        assert r_up.status_code == 200
        batch_id = r_up.json()["batch_id"]

        r_sse = client.get(f"/api/import/{batch_id}/events")
        assert r_sse.status_code == 200
        events = [
            json.loads(line.removeprefix("data: "))
            for line in r_sse.text.splitlines()
            if line.startswith("data: ")
        ]

        searchable_ids = [e["article_id"] for e in events if e.get("stage") == "searchable"]
        assert searchable_ids == [s[1] for s in specs]

        done_events = [e for e in events if e.get("stage") == "done"]
        assert len(done_events) == 1
        assert done_events[0]["summary"] == {"submitted": 4, "searchable": 4, "failed": []}

        # All 4 articles must be in /api/corpus and immediately searchable by each unique term
        corpus_ids = {a["article_id"] for a in client.get("/api/corpus").json()["articles"]}
        assert corpus_ids == {s[1] for s in specs}

        for _, expected_aid, _, body in specs:
            unique_token = [w for w in body.split() if w.startswith(("Cobaltalpha", "Zirconbeta", "Xenongamma", "Quartzdelta"))][0]
            res = client.get("/api/search", params={"q": unique_token}).json()
            assert res["status"] == "ok"
            assert res["results"][0]["article_id"] == expected_aid


def test_raw_preview_finds_real_body_after_long_navigation(tmp_path: Path):
    db = tmp_path / "preview.db"
    store = CorpusStore(db)
    html = (Path(__file__).parents[1] / "data/raw/articles/c640a60310.html").read_text(
        encoding="utf-8"
    )
    article = parse_article_html(
        html, source_url="https://www.scut.edu.cn/en/2026/0709/c640a60310/page.htm"
    )
    store.upsert_article(article, raw_html=html)
    with TestClient(create_app(db_path=db)) as client:
        response = client.get(f"/api/articles/{article.article_id}/raw")
    data = response.json()
    start = data["raw_html_start"]
    assert start > 3500
    assert html[start:start + 3500] == data["raw_html_excerpt"]
    assert "On June 17" in data["raw_html_excerpt"]
    assert data["cleaner_comparison"]["bs4"]["paragraphs"] == len(data["passages"]) == 4
    assert data["cleaner_comparison"]["bs4"]["footer_leak_lines"] == 0


def test_read_only_blocks_import_and_live_inference(tmp_path, monkeypatch):
    _build_test_client(tmp_path)
    monkeypatch.setattr("scut_insight.ask.DEEPSEEK_API_KEY", "unused")
    app = create_app(db_path=tmp_path / "api_test.db", read_only=True)
    client = TestClient(app)
    assert client.get("/api/corpus").json()["read_only"]
    status = client.get("/api/status").json()
    assert status["app_version"] == APP_VERSION and not status["llm_available"]
    assert client.post("/api/import", files={"files": ("test.html", b"hello")}).status_code in {404, 405}
    assert client.get("/api/import/id/events").status_code == 404
    assert client.post("/api/ask", json={"q": "UNU"}).json()["status"] == "missing_api_key"
    assert client.get("/api/search", params={"q": '"Global AI Network"'}).json()["results"]
