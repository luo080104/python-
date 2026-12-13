"""Serve an extracted static release or single-file directory on loopback only.
Usage: python reports/live/folio_check.py PATH_TO_STATIC_ROOT OUTPUT_DIRECTORY
Requires Playwright and Chromium.
"""

import http.server
import json
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

out = Path(sys.argv[2]).resolve()
out.mkdir(parents=True, exist_ok=True)
os.chdir(sys.argv[1])


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
        args=["--disable-webgl"],
    )
    for w in [1440, 390, 320]:
        p = b.new_page(
            viewport={"width": w, "height": 844},
            reduced_motion="reduce",
            is_mobile=w < 500,
            has_touch=w < 500,
        )
        errors = []
        foreign = []

        def guard(route):
            if route.request.url.startswith(url):
                route.continue_()
            else:
                foreign.append(route.request.url)
                route.abort()

        p.route("**/*", guard)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.set_default_timeout(5200)
        p.goto(url)
        p.fill("#q", "confucuis")
        expect(p.locator("#queryHints")).to_contain_text("Confucius", ignore_case=True)
        p.press("#q", "Escape")
        p.fill("#q", "巴里孔子学院原计划几月揭牌")
        p.press("#q", "Enter")
        expect(p.locator("#list .res").first).to_have_attribute("data-id", "c640a60310")
        expect(p.locator("#list .res").first).to_contain_text("October")
        print(
            w,
            p.locator("#bootline").inner_text(),
            p.locator("#resTitle").inner_text(),
            errors,
            foreign,
        )
        assert not errors
        assert p.evaluate("document.documentElement.scrollWidth") <= w
        p.click(".folio-open")
        expect(p.locator(".folio-page")).to_have_count(2)
        expect(p.locator(".folio-page").first).to_contain_text(
            "scheduled to be inaugurated in October"
        )
        expect(p.locator(".folio-page").last).to_contain_text("Unveiled in 2026")
        p.screenshot(path=out / ("read" + str(w) + ".png"))
        assert p.evaluate(
            "document.querySelector('.folio').scrollWidth<=document.querySelector('.folio').clientWidth"
        )
        with p.expect_download() as dl:
            p.click(".folio-export")
        md = dl.value.path().read_text(encoding="utf8")
        assert (
            "scheduled to be inaugurated in October" in md and "Unveiled in 2026" in md
        )
        dl.value.save_as(out / "notes.md")
        p.locator(".folio-pin").last.click()
        p.locator(".folio-rail button").last.click()
        expect(p.locator(".folio-page").last).to_contain_text("Umberto Fratino")
        p.locator(".folio-tabs button").nth(1).click()
        expect(p.locator(".folio-page").last).to_contain_text("On July 25")
        p.locator(".folio-tabs button").last.click()
        p.locator(".folio-ref select").first.select_option("c640a61024")
        p.locator(".folio-page").first.locator("[aria-label=下一段]").click()
        expect(p.locator(".folio-turn").first).to_contain_text("第 2")
        p.click(".folio-close")
        expect(p.locator("#savedCount")).to_have_text("1 条")
        p.locator("#savedEntries button").click()
        expect(
            p.locator("#readerPane .proof" if w > 900 else "#drawer .proof")
        ).to_contain_text("Unveiled in 2026")
        if w < 900:
            p.click("#drawer .close")
        with p.expect_download() as dl:
            p.click("#saveEvidence")
        dl.value.save_as(out / "evidence.json")
        p.click("[data-view=data]")
        expect(p.locator("#dataGrid")).to_contain_text("11、12、13、14")
        p.click("[data-view=search]")
        print("folio pass", w, foreign, errors)
        assert not foreign and not errors
        p.evaluate("localStorage.clear()")
        p.reload()
        p.wait_for_selector("#q:enabled")
        saved = json.loads((out / "evidence.json").read_text(encoding="utf8"))
        good = saved["quotes"][0]
        saved["quotes"] = [
            good,
            good,
            dict(good, text="fake"),
            dict(good, source_url="https://wrong.invalid"),
        ]

        def transfer():
            p.locator("#transfer input").set_input_files(
                dict(
                    name="quotes.json",
                    mimeType="application/json",
                    buffer=json.dumps(saved).encode(),
                )
            )

        transfer()
        expect(p.locator("#transfer")).to_contain_text(
            "可合并 1 条 · 重复 1 条 · 无法核实 2 条"
        )
        p.click("#mergeQuotes")
        expect(p.locator("#savedCount")).to_have_text("1 条")
        transfer()
        expect(p.locator("#transfer")).to_contain_text("可合并 0 条 · 重复 2 条")
        p.reload()
        expect(p.locator("#savedCount")).to_have_text("1 条")
        print("transfer pass", w, foreign, errors)
        assert not foreign and not errors
        p.close()
    b.close()
server.shutdown()
