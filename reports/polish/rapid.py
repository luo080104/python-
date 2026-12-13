import sys

from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path="/usr/bin/chromium", args=["--disable-webgl"]
    )
    for w, h in [(390, 844), (1440, 900), (320, 844)]:
        for mode in ["reduce", "no-preference"]:
            p = b.new_page(
                viewport=dict(width=w, height=h),
                is_mobile=w < 500,
                has_touch=w < 500,
                reduced_motion=mode,
            )
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.set_default_timeout(5000)
            p.goto(sys.argv[1])
            p.locator(".folio-entry").click()
            target = p.locator(".folio-rail button")
            for i in [2, 1, 0, 2, 1]:
                if w < 500:
                    target.nth(i).tap()
                else:
                    target.nth(i).click()
            stats = p.evaluate(
                """()=>document.querySelector('.folio').getAnimations({subtree:true}).map(a=>a.animationName||a.transitionProperty||a.playState)"""
            )
            p.wait_for_timeout(850)
            sel = p.locator(".folio-rail button[aria-pressed=true]")
            t = p.locator(".target-page blockquote")
            assert (
                "后续确认" in sel.inner_text() and "Unveiled in 2026" in t.inner_text()
            )
            btn = sel.bounding_box()
            c = p.locator(".rail-cursor").bounding_box()
            gap = abs(btn["x"] + btn["width"] / 2 - c["x"] - c["width"] / 2)
            print(w, mode, "cursor error px", gap, "active animations", stats, errors)
            assert gap < 1.1 and not errors and (mode != "reduce" or not stats)
            pin = p.locator(".target-page .folio-pin")
            pin.click()
            assert p.locator(".target-page.kept").count() == 1
            p.locator(".folio-close").click()
            p.close()
    b.close()
