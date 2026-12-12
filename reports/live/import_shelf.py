"""Check bookmark migration using a disposable database, including a failed import."""

import argparse
import json
import shutil
import socket
import threading
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from playwright.sync_api import expect, sync_playwright

from scut_insight.app import create_app
from scut_insight.config import PROJECT_ROOT


def exercise(browser, url, folder):
    page = browser.new_page(
        viewport={"width": 1440, "height": 900}, reduced_motion="reduce"
    )
    page.set_default_timeout(10000)
    page.goto(url)
    page.fill("#q", "Confucius Institute in Bari")
    page.press("#q", "Enter")
    pid = "c640a60310-v1-p4"
    expect(page.locator("#readerPane .proof")).to_have_attribute("data-pid", pid)
    quote = page.inner_text("#readerPane .proof-quote")
    page.click("#readerPane .save-quote")
    saved = page.locator("#savedEntries button")
    expect(saved).to_have_count(1)
    page.click("[data-view=data]")
    fixtures = PROJECT_ROOT / "tests/fixtures"
    page.set_input_files(
        "#importFileInput",
        [fixtures / "sample_real_import.html", fixtures / "sample_empty.html"],
    )
    with page.expect_response("**/api/corpus", timeout=20000) as result:
        page.click(".tray-act .primary")
    payload = result.value.json()
    assert len(payload["articles"]) == 61
    assert payload["corpus_version"].startswith("local-")
    expect(page.locator(".tray-out")).to_contain_text("1 个失败")
    page.click("[data-view=search]")
    expect(saved).to_have_count(1)
    page.reload()
    expect(saved).to_have_count(1)
    saved.first.click()
    expect(page.locator("#drawer .proof")).to_have_attribute("data-pid", pid)
    assert page.inner_text("#drawer .proof-quote") == quote
    page.click("#drawer .close")
    with page.expect_download() as download:
        page.click("#saveEvidence")
    dest = folder / "evidence.json"
    download.value.save_as(dest)
    assert pid in dest.read_text("utf8")
    print(
        "61 articles, 1 rejected file. Bookmark survived import and reload. Quote and export OK."
    )
    key = "scut-saved-passages/" + payload["corpus_version"]
    entries = json.loads(page.evaluate("k=>localStorage.getItem(k)", key))
    entries[0]["content_hash"] = "stale"
    page.evaluate("([k,v])=>localStorage.setItem(k,v)", [key, json.dumps(entries)])
    page.reload()
    page.wait_for_selector(".issue-open")
    expect(saved).to_have_count(0)
    print("Changed article hash excluded. No older bookmark resurrected.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with TemporaryDirectory() as tmp, socket.socket() as sock:
        folder = Path(tmp)
        db = folder / "news.db"
        shutil.copyfile(PROJECT_ROOT / "data/processed/scut_insight.db", db)
        sock.bind(("127.0.0.1", 0))
        app = create_app(db_path=db, import_step_delay=0.01)
        server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.05)
            assert server.started
            with sync_playwright() as pw:
                browser = pw.chromium.launch(
                    executable_path=args.chromium, args=["--disable-webgl"]
                )
                exercise(browser, f"http://127.0.0.1:{sock.getsockname()[1]}", folder)
                browser.close()
        finally:
            server.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    main()
