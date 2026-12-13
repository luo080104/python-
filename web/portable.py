"""Bundle an existing standalone build as a local HTML file. Requires esbuild."""

import argparse
import base64
import json
import mimetypes
import re
import subprocess
import tempfile
from pathlib import Path
from shutil import copytree


def bundle(folder, dest, esbuild):
    if not (folder / "js/local.js").exists():
        raise ValueError("Start from the standalone build")
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp) / "app"
        copytree(folder, base)
        files = {
            f.stem: json.loads(f.read_bytes()) for f in (base / "data").glob("*.json")
        }
        api = base / "js/api.js"
        source = api.read_text(encoding="utf8")
        source = (
            source[: source.index("async function data(")]
            + (
                "const cache="
                + json.dumps(files, ensure_ascii=False, separators=(",", ":"))
                + "; async function data(id){return cache[id];}\n"
            )
            + source[source.index("export async function loadCorpus") :]
        )
        api.write_text(source, encoding="utf8")
        script = subprocess.check_output(
            [
                esbuild,
                "js/main.js",
                "--bundle",
                "--minify",
                "--format=iife",
                "--legal-comments=inline",
            ],
            cwd=base,
        ).decode()
        html = (base / "index.html").read_text(encoding="utf8")
        html = re.sub(
            r'<link rel="stylesheet" href="([^"]+)">',
            lambda m: "<style>" + (base / m[1]).read_text(encoding="utf8") + "</style>",
            html,
        )
        license_text = (base / "vendor/three/LICENSE").read_text(encoding="utf8")
        gsap = (base / "vendor/gsap/gsap.min.js").read_text(encoding="utf8")
        js = "/* " + license_text + " */\n" + gsap + "\n;" + script
        for asset in (base / "assets").iterdir():
            uri = (
                "data:"
                + mimetypes.guess_type(asset.name)[0]
                + ";base64,"
                + base64.b64encode(asset.read_bytes()).decode()
            )
            html = html.replace("../assets/" + asset.name, uri).replace(
                "assets/" + asset.name, uri
            )
            js = js.replace("assets/" + asset.name, uri)
        js = re.sub(r"</script", lambda m: "<\\/script", js, flags=re.I)
        html = (
            html[: html.index("<script defer")]
            + "<script>"
            + js
            + "</script>\n</body></html>"
        )
        dest.write_text(html, encoding="utf8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("folder", type=Path)
    cli.add_argument("dest", type=Path)
    cli.add_argument("--esbuild", default="esbuild")
    opts = cli.parse_args()
    bundle(opts.folder, opts.dest, opts.esbuild)
