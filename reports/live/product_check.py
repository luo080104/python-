"""Run with two local URLs and an output folder. The second URL serves the single HTML.
The public-build check injects one failed sample request. The single-file check switches
the browser offline after initial navigation, with storage denied at 320 px.
"""

import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(sys.argv[3])
root.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path="/usr/bin/chromium", args=["--disable-webgl"]
    )
    for w, offline in [(1440, False), (390, False), (320, True), (1440, True)]:
        p = b.new_page(
            viewport={"width": w, "height": 840},
            is_mobile=w < 500,
            has_touch=w < 500,
            reduced_motion="reduce" if w == 320 else "no-preference",
        )
        p.set_default_timeout(9000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        if offline and w == 320:
            p.add_init_script(
                """for (const name of ["localStorage","sessionStorage"]) Object.defineProperty(window,name,{get(){throw Error("Disabled storage")}})"""
            )
        p.goto(sys.argv[2] if offline else sys.argv[1])
        if offline:
            p.context.set_offline(True)
        loc = p.locator

        def check():
            assert p.evaluate("document.documentElement.scrollWidth") <= w, (w, p.url)
            assert "试看" not in loc("body").inner_text()

        expect(loc("#q")).to_be_enabled()
        check()
        for q, answer in [
            ("华工合唱队一共去了几个人", "43 young singers"),
            ("广东省科学技术奖今年华工拿了多少项一等奖", "不能确认 2026"),
            ("出访巴里的代表团住在哪家酒店", "证据不足"),
        ]:
            p.fill("#q", q)
            p.press("#q", "Enter")
            expect(loc("#resTitle")).to_contain_text(q)
            expect(loc("#results")).to_contain_text(answer)
            check()
        loc("[data-view=lab]").click()
        p.fill("#rankInput", "第四次办的文化节在哪个广场")
        p.press("#rankInput", "Enter")
        expect(loc(".rank .tt button").first).to_contain_text("4th")
        loc(".knob").press("End")
        expect(loc(".knob")).to_have_attribute("aria-valuenow", "100")
        loc(".reset-weight").click()
        expect(loc(".knob")).to_have_attribute("aria-valuenow", "30")
        check()
        p.wait_for_timeout(420)
        loc(".rank .tt button").first.click()
        expect(loc("#drawer .proof")).to_contain_text("E2 Square")
        pid = loc("#drawer .proof").get_attribute("data-pid")
        if offline and w == 320:
            loc("#drawer .save-quote").click()
            expect(loc("#drawer .save-quote")).to_contain_text("仅本页收藏")
            expect(loc("#savedCount")).to_have_text("1 条")
        loc("#drawer .check-source").click()
        expect(loc(".source-focus .raw-pid")).to_have_attribute("title", pid)
        loc(".source-focus .raw-pid").click()
        expect(loc("#drawer .proof")).to_have_attribute("data-pid", pid)
        loc("#drawer .close").click()
        check()
        p.fill(".source-filter input", "doesnotexist123")
        expect(loc(".raw-controls button")).to_be_disabled()
        p.get_by_text("清除筛选", exact=True).click()
        p.fill(".source-filter input", "Bari Confucius")
        p.press(".source-filter input", "Enter")
        expect(loc(".raw-diff-out h4")).to_contain_text("Bari")
        if not offline:
            p.route(
                "**/data/c640a60310.json",
                lambda route: route.fulfill(status=403, body="test"),
                times=1,
            )
            p.fill(".source-filter input", "c640a60310")
            p.press(".source-filter input", "Enter")
            expect(loc(".raw-diff-out [role=alert]")).to_be_visible()
            loc(".raw-diff-out").get_by_text("重试", exact=True).click()
            expect(loc(".raw-pre")).to_contain_text("On June 17")
        loc(".audit-run").click()
        expect(loc(".audit-items .pass")).to_have_count(4)
        with p.expect_download() as d:
            loc(".audit-download").click()
        report = json.loads(d.value.path().read_bytes())
        assert (
            report["articles"] == 117
            and report["passages"] == 412
            and report["flagged"] == []
        )
        (root / "audit.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2)
        )
        loc(".flow-tools button").last.click()
        p.wait_for_function("document.querySelector('.gel-film').readyState>=1")
        expect(loc(".gel-film")).to_be_visible()
        loc(".audit-run").click()
        p.wait_for_function("document.querySelector('.gel-film').currentTime>0.12")
        p.wait_for_timeout(650)
        if not offline:
            loc(".audit-panel").screenshot(path=root / f"gel-{w}.png")
        loc("[data-view=overview]").click()
        assert loc(".gel-film").evaluate("v=>v.paused")
        check()
        loc("[data-view=atlas]").click()
        loc(".node.topic").first.wait_for()
        check()
        loc("[data-view=search]").click()
        check()
        print(
            w,
            "offline" if offline else "web",
            "search, weight, source, audit download, gel, 5 tabs OK",
            errors,
        )
        assert not errors
        p.close()
