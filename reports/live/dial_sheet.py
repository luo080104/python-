"""Render the text-free fallback from the live model with Chromium and FFmpeg."""

import argparse
import base64
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def render(url, chromium, folder):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=chromium, args=["--enable-unsafe-swiftshader"]
        )
        page = browser.new_page(viewport={"width": 390, "height": 239})
        page.goto(url.rstrip("/") + "/js/dial-pose.js")
        page.evaluate("""async () => {
          document.body.replaceChildren();
          const el = document.createElement('div');
          el.style.cssText='width:390px;height:239px;';
          document.body.append(el);
          const {createDialFinish} = await import('/js/dial-finish.js');
          const draw = createDialFinish(el, () => {});
          if (!draw) throw Error('WebGL is required to render the sheet');
          const blank = {value:'',legend:''};
          window.paintFrame = i => {
            draw(.78+8.95*i/119,[0,0],blank,blank,1,false);
            if (!el.classList.contains('has-finish')) throw Error('Lost WebGL context');
            return el.firstElementChild.toDataURL('image/png').split(',')[1];
          };
        }""")
        for i in range(120):
            png = page.evaluate("i => paintFrame(i)", i)
            (folder / f"{i:03}.png").write_bytes(base64.b64decode(png))
        browser.close()


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--url", default="http://127.0.0.1:8000")
    cli.add_argument("--chromium")
    cli.add_argument("--out", required=True, type=Path)
    args = cli.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as directory:
        folder = Path(directory)
        render(args.url, args.chromium, folder)
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-n",
                "-i",
                folder / "%03d.png",
                "-vf",
                "tile=10x12",
                "-frames:v",
                "1",
                "-quality",
                "91",
                "-compression_level",
                "5",
                args.out,
            ],
            check=True,
        )
