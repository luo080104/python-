"""Exercise the real controls, then inject the local axe-core build only in Chromium."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def audit(page, view, width):
    result = page.evaluate("""async () => {
        const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'];
        const r = await axe.run(document, {runOnly:{type:'tag',values:tags}});
        return {version:axe.version, passes:r.passes.length,
                incomplete:r.incomplete.map(v=>v.id),
                violations:r.violations.map(v=>({id:v.id,impact:v.impact,
                  nodes:v.nodes.map(n=>({target:n.target,reason:n.failureSummary}))}))};
    }""")
    return {"width": width, "view": view, **result}


def run(browser, args, width, height):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        reduced_motion="reduce",
        is_mobile=width < 500,
        has_touch=width < 500,
    )
    page.goto(args.url)
    page.wait_for_selector("#pressDial:enabled")
    page.add_script_tag(path=str(args.axe))
    page.evaluate("document.fonts.ready")
    yield audit(page, "home", width)
    page.click(".issue-open")
    yield audit(page, "reading-room", width)
    page.keyboard.press("Escape")
    page.fill("#q", "Confucius Institute in Bari")
    page.press("#q", "Enter")
    page.wait_for_selector("#list .res")
    yield audit(page, "results", width)
    page.locator("#list .res").first.click()
    page.locator(".proof:visible").first.click()
    yield audit(page, "context", width)
    page.locator(".reader:visible .digest summary").first.click()
    yield audit(page, "digest", width)
    if page.locator("#drawer .close").is_visible():
        page.click("#drawer .close")
    for view in ["atlas", "overview", "lab", "data"]:
        page.click(f'.tabs [data-view="{view}"]')
        page.wait_for_selector(f"#v-{view}:visible")
        yield audit(page, view, width)
        if view == "lab":
            page.select_option("#labQ", "international cooperation")
            page.click(".rank-compare summary")
            page.wait_for_selector(".compare-row")
            yield audit(page, "paired-ranks", width)
            page.click(".rank-switch")
            yield audit(page, "rank-lines", width)
        if view == "data":
            page.click(".topic-audit summary")
            yield audit(page, "topic-audit", width)
            if page.locator(".audit-run").count():
                page.click(".audit-run")
                yield audit(page, "snapshot-check", width)
            page.click(".raw-details > summary")
            page.click(".raw-controls button")
            page.wait_for_selector(".raw-pre")
            yield audit(page, "source-comparison", width)
        if view == "atlas":
            page.click(".node.topic[aria-label^=国际合作] .dot")
            page.wait_for_selector(".fan-pager")
            yield audit(page, "reports", width)
            page.keyboard.press("Escape")
    page.close()


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--url", default="http://127.0.0.1:8000")
    cli.add_argument("--chromium")
    cli.add_argument("--axe", type=Path, required=True)
    args = cli.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        rows = [
            row
            for w, h in [(1440, 900), (390, 844)]
            for row in run(browser, args, w, h)
        ]
        print(json.dumps(rows, ensure_ascii=False, indent=2))
        browser.close()
