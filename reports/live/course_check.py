"""Replay the assignment prompts, evidence warnings and multi-sentence bookmarks."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:8000")
parser.add_argument("--chromium")
parser.add_argument("--out", type=Path)
args = parser.parse_args()
out = args.out
if out:
    out.mkdir(exist_ok=True, parents=True)
root = Path(__file__).resolve().parents[2]
dev = (root / "benchmarks/dev/queries.jsonl").read_text(encoding="utf-8").splitlines()
questions = [
    json.loads(line)["query"]
    for line in dev
    if json.loads(line)["query_id"].startswith("dev-unans-")
]
assert len(questions) == 3
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=args.chromium, args=["--disable-webgl"])
    for w in [1440, 390, 320]:
        p = b.new_page(
            viewport={"width": w, "height": 900 if w > 600 else 844},
            is_mobile=w < 600,
            has_touch=w < 600,
            reduced_motion="reduce",
        )
        p.set_default_timeout(5000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(args.url)
        p.wait_for_selector("#pressDial:enabled")

        def search(q):
            p.fill("#q", q)
            p.press("#q", "Enter")
            expect(p.locator("#resTitle")).to_contain_text(q)
            p.wait_for_timeout(300)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

        search("What are the latest research achievements at SCUT?")
        expect(p.locator(".res .tt").first).to_contain_text("Collaborative Research")
        if out:
            p.screenshot(path=out / f"latest-{w}.png")
        search("Find news related to international cooperation")
        assert all(
            "国际合作" in x for x in p.locator(".res .m").all_text_contents()[:5]
        )
        for question in questions:
            search(question)
            expect(p.locator(".evidence-warning")).to_be_visible()
        if out:
            p.screenshot(path=out / f"warn-{w}.png")
        search("SCUT Choir")
        p.locator("#list .res").first.click()
        h = p.locator("#drawer" if w < 600 else "#readerPane")
        h.locator(".digest summary").click()
        h.locator(".digest").evaluate("e=>e.scrollIntoView({block:'center'})")
        if out:
            p.screenshot(path=out / f"digest-{w}.png")
        if w < 600:
            expect(h.locator(".close").first).to_be_in_viewport()
        lines = h.locator(".digest li span").all_text_contents()
        assert len(lines) == 2
        for i in range(2):
            h.locator(".digest li button").nth(i).click()
            expect(h.locator(".proof-quote")).to_have_text(lines[i])
            h.locator(".save-quote").click()
        p.reload()
        expect(p.locator("#savedEntries button")).to_have_count(2)
        p.locator("#savedEntries button").last.click()
        expect(p.locator("#drawer .proof-quote")).to_have_text(lines[-1])
        p.locator("#drawer .save-quote").click()
        p.locator("#drawer .close").click()
        expect(p.locator("#savedEntries button")).to_have_count(1)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        p.click(".tabs [data-view=lab]")
        p.select_option("#labQ", "international cooperation")
        for method in ["tfidf", "bm25"]:
            name = "TF-IDF" if method == "tfidf" else "BM25"
            p.get_by_role("button", name=name, exact=True).click()
            expect(p.locator(".rank-active")).to_have_text(name)
            reply = p.request.get(
                args.url.rstrip("/") + "/api/search",
                params={"q": "international cooperation", "method": method, "top_k": 8},
            ).json()
            ids = [r["article_id"] for r in reply["results"]]
            assert ids == p.locator(".rank tbody tr").evaluate_all(
                "rows => rows.map(r=>r.dataset.id)"
            )
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if out:
                p.wait_for_timeout(400)
                p.screenshot(path=out / f"{method}-{w}.png")
        assert not errors, errors
        print(w, "OK", flush=True)
        p.close()
    b.close()
