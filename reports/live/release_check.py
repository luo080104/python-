"""Exercise 2.0 on a read-only classroom snapshot, including real downloads."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


def check(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 844},
                            is_mobile=width < 500, has_touch=width < 500)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(8000)
    page.goto(url)
    page.fill("#q", "“Confucius Institute in Bari”")
    page.press("#q", "Enter")
    expect(page.locator("#resExplain")).to_contain_text("精确检索")
    page.locator("#list .res").first.click()
    host = "#drawer" if width < 500 else "#readerPane"
    quote = page.inner_text(host + " .proof-quote")
    assert "confucius institute in bari" in quote.lower()
    page.click(host + " .save-quote")
    if width < 500:
        page.click("#drawer .close")
    with page.expect_download() as download:
        page.click("#saveEvidence")
    with TemporaryDirectory() as tmp:
        dest = Path(tmp) / "evidence.json"
        download.value.save_as(dest)
        data = json.loads(dest.read_text(encoding="utf-8"))
        assert len(data["quotes"]) == 1
        assert data["quotes"][0]["text"] == quote
    page.click("[data-view=data]")
    expect(page.locator("#importFileInput")).to_have_count(0)
    page.click(".raw-details summary")
    with page.expect_response("**/api/articles/c640a60310/raw") as resp:
        page.select_option(".raw-select", "c640a60310")
    assert resp.value.status == 200
    expect(page.locator(".raw-pid")).to_have_count(4)
    with page.expect_response("**/api/articles/c640a60310/raw") as reload_resp:
        page.click(".raw-controls button")
    assert reload_resp.value.status == 200
    expect(page.locator(".raw-pre")).to_contain_text("On June 17")
    page.click("[data-view=atlas]")
    page.locator(".node.topic[aria-label^=国际合作] .dot").click()
    expect(page.locator(".first-light")).to_have_count(0)
    page.wait_for_selector(".chip-a.in")
    assert not errors, errors
    page.close()
    print(width, "exact query, export, raw HTML 200 twice, no upload, early star selection OK", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--url", required=True)
    cli.add_argument("--chromium")
    args = cli.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=args.chromium, args=["--disable-webgl"])
        for size in [1440, 390]:
            check(b, args.url, size)
        b.close()
