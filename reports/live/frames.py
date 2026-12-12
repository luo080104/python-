"""Step the live atlas at 30 Hz, keeping CSS animations on the same clock as JS.

Run separately from wall-time usability tests. This checks geometry, initial
lock and arrival opacity. It is not a renderer performance measurement.
"""

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright


def run(w, h, args):
    out = args.out / str(w)
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=args.chromium, args=["--disable-webgl"])
        p = b.new_page(
            viewport=dict(width=w, height=h), is_mobile=w < 500, has_touch=w < 500
        )
        now = datetime.now(timezone.utc)
        p.clock.install(time=now)
        p.goto(args.url.rstrip("/") + "/#atlas")
        n = p.locator(".node.topic[aria-label^=国际合作] .dot")
        n.wait_for()
        p.wait_for_timeout(950)
        p.clock.pause_at(now + timedelta(seconds=30))
        p.evaluate("""() => {
   window.originMS=performance.now()
   window.capture = () => {
    let t=performance.now()-originMS
    for(const a of document.getAnimations()) {
      if(a.t0===undefined) {
        a.t0=t
        a.pause()
      }
      a.currentTime=t-a.t0
    }
    const dot = document.querySelector('.sel .dot')
    if(!dot)return {t}
    const {x,y,width,height}=dot.getBoundingClientRect()
    const paths = [...document.querySelectorAll('.fanpath')].slice(-document.querySelectorAll('.chip-a').length)
    const lead=document.querySelector('.fanpath')
    const emitting=Number(lead.getAttribute('stroke-dashoffset'))<1
    const source=lead.getPointAtLength(0).matrixTransform(lead.getScreenCTM())
    const rimGap=Math.abs(Math.hypot(source.x-x-width/2,source.y-y-height/2)-width/2)
    return {t,emitting,rimGap,x:x+width/2,y:y+height/2,r:width/2,halo:getComputedStyle(dot.parentNode.querySelector('.halo')).opacity,
     cards:[...document.querySelectorAll('.chip-a')].map((c,i)=>{
      const path=paths[i], point=path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM())
      const box=c.getBoundingClientRect()
      return {id:c.dataset.id,visible:c.classList.contains('in'),opacity:Number(getComputedStyle(c).opacity),s:1-Number(path.getAttribute('stroke-dashoffset')),delta:Math.hypot(box.x-2-point.x,box.y+box.height/2-point.y)}
     })}
   }
  }""")
        frames = []
        for i in range(138):
            if i == 18:
                bb = n.bounding_box()
                pt = [bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2]
                (p.touchscreen.tap if w < 500 else p.mouse.click)(*pt)
            record = p.evaluate("capture()")
            frames.append(record)
            if args.images:
                p.screenshot(path=out / f"{i:03}.jpg", quality=94)
            p.clock.run_for(round((i + 1) * 1000 / 30) - round(i * 1000 / 30))
        (out / "frames.json").write_text(json.dumps(frames, indent=1))
        data = frames[18:]
        assert all(
            abs(f["x"] - pt[0]) < 0.1 and abs(f["y"] - pt[1]) < 0.1 for f in data[:6]
        )
        lit = [f for f in data if f["emitting"]]
        assert lit and abs(lit[0]["x"] - lit[-1]["x"]) > 1
        assert max(f["rimGap"] for f in lit) < 0.1
        print(
            w,
            "ms to first light",
            lit[0]["t"] - 600,
            "max rim gap",
            max(f["rimGap"] for f in lit),
        )
        assert all(c["visible"] == (c["s"] == 1) for f in data for c in f["cards"])
        assert all(
            (c["opacity"] >= 0.6) == c["visible"] for f in data for c in f["cards"]
        )
        assert all(c["delta"] <= 1 for f in data for c in f["cards"])
        assert len(data[-1]["cards"]) == (4 if w == 390 else 7)
        assert all(c["visible"] for c in data[-1]["cards"])
        assert float(data[5]["halo"]) > float(data[0]["halo"])
        print(
            w,
            len(data),
            "frames",
            max(c["delta"] for f in data for c in f["cards"]),
            [
                (i - 18, f["t"] - 600)
                for i, f in enumerate(frames)
                if i > 18
                and sum(c["visible"] for c in f["cards"])
                > sum(c["visible"] for c in frames[i - 1]["cards"])
            ],
        )
        b.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium")
    parser.add_argument("--images", action="store_true")
    args = parser.parse_args()
    for w, h in ((1440, 900), (390, 844)):
        run(w, h, args)
