"""Replay the public development questions through the real form and rendered rows.

Use a running clean copy of the frozen service and Playwright's Chromium. No key
or generation request is needed. The separate HTTP check also exercises Ask.
"""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def jsonl(name):
    rows = (ROOT / "benchmarks/dev" / name).read_text(encoding="utf-8").splitlines()
    return [json.loads(row) for row in rows if row.strip()]


def check(page, url):
    labels = {r["query_id"]: r for r in jsonl("qrels.jsonl")}
    corpus = page.request.get(url + "/api/corpus").json()
    articles = {a["article_id"]: a for a in corpus["articles"]}
    page.goto(url)
    rows = []
    for item in jsonl("queries.jsonl"):
        qid = item["query_id"]
        label = labels[qid]
        assert label["corpus_sha256"] == corpus["corpus_sha256"]
        filters = item["filters"]
        page.fill("#q", item["query"])
        with page.expect_response("**/api/search?*") as response:
            page.press("#q", "Enter")
        expect(page.locator("#pressDial")).not_to_have_attribute("aria-busy", "true")
        if filters["topic"]:
            with page.expect_response("**/api/search?*") as response:
                page.locator("#filters").get_by_text(
                    filters["topic"], exact=True
                ).click()
            expect(page.locator("#pressDial")).not_to_have_attribute(
                "aria-busy", "true"
            )
        if filters["date_from"]:
            with page.expect_response("**/api/search?*") as response:
                page.select_option(".month-filter", filters["date_from"][:7])
            expect(page.locator("#pressDial")).not_to_have_attribute(
                "aria-busy", "true"
            )

        result = response.value.json()
        assert result["query"] == item["query"]
        hits = result["results"]
        # Compare all pages with the API, then return to the first three.
        expect(page.locator("#list .res")).to_have_count(min(len(hits), 10))
        pager = page.locator(".result-pages .archive-pages")
        for offset in range(0, len(hits), 10):
            if offset:
                pager.get_by_text("下一页", exact=True).click()
            ids = page.locator("#list .res").evaluate_all("rows => rows.map(r => r.dataset.id)")
            assert ids == [r["article_id"] for r in hits[offset:offset + 10]], qid
        for _ in range(10, len(hits), 10):
            pager.get_by_text("上一页", exact=True).click()
        cards = page.locator("#list li:has(.res)").evaluate_all(
            """lis => lis.slice(0,3).map(li=>({
              id:li.querySelector('.res').dataset.id,
              sentence:li.querySelector('.sn')?.textContent,
              url:li.querySelector('.result-source').href
            }))"""
        )
        visible = {}
        for card, hit in zip(cards, hits[:3], strict=True):
            aid = card["id"]
            assert aid == hit["article_id"]
            assert card["url"] == articles[aid]["source_url"]
            if excerpt := hit.get("excerpt"):
                assert card["sentence"] == excerpt["text"], (qid, card)
                # The two-line list preview may be clipped. Score the complete
                # sentence the reader renders after activating the actual row.
                mobile = page.viewport_size["width"] <= 900
                result_button = page.locator(f'#list .res[data-id="{aid}"]')
                if mobile:
                    result_button.tap()
                else:
                    result_button.click()
                host = page.locator("#drawer" if mobile else "#readerPane")
                proof = host.locator(".proof")
                expect(proof).to_be_visible()
                expect(proof).to_have_attribute("data-pid", excerpt["passage_id"])
                sentence = proof.locator(".proof-quote").text_content()
                assert sentence == excerpt["text"], qid
                assert host.locator("a.go").get_attribute("href") == card["url"]
                visible[aid, excerpt["passage_id"]] = normalized(sentence)
                if mobile:
                    host.locator(".close").tap()
                    expect(host).to_be_hidden()
        relevant = {a["article_id"] for a in label["articles"] if a["grade"] > 0}
        supported = any(
            group
            and all(
                normalized(g["quote"])
                in visible.get((g["article_id"], g["passage_id"]), "")
                for g in group
            )
            for group in label["acceptable_sets"]
        )
        rows.append(
            {
                "query_id": qid,
                "answerable": label["answerable"],
                "article_hit_at_3": any(c["id"] in relevant for c in cards),
                "evidence_supported": supported,
                "search_candidates": len(hits),
                "rendered_top_three": [c["id"] for c in cards],
            }
        )
    return rows


def normalized(value):
    return " ".join(value.split()).casefold()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--chromium", help="Optional system Chromium executable")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=args.chromium, args=["--disable-webgl"]
        )
        output = {}
        for width in (1440, 390):
            page = browser.new_page(
                viewport={"width": width, "height": 900 if width > 500 else 844},
                has_touch=width < 500,
                is_mobile=width < 500,
                reduced_motion="reduce",
            )
            output[width] = check(page, args.url.rstrip("/"))
            page.close()
        assert output[1440] == output[390]
        print(json.dumps(output, indent=2))
        browser.close()
