"""Build a self-contained static site usable at a domain root or a subpath."""

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from web.history import verify
from web.portable import bundle
from web.standalone import standalone


def publish_files(out: Path, feed: Path, esbuild: str):
    if out.exists() and any(out.iterdir()):
        raise ValueError("Build into an empty directory")
    meta = verify(feed)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        src = Path(folder) / "source"
        standalone(src, feed)
        bundle(src, out / "SCUT-Insight.html", esbuild)
        for name in ("assets", "data", "vendor/gsap"):
            shutil.copytree(src / name, out / name)
        shutil.copy(src / "vendor/three/LICENSE", out / "THREE-LICENSE.txt")
        # Keep WebGL code out of the critical search path. Hash every generated
        # module so a rolling static deployment cannot mix old and new imports.
        subprocess.run(
            [
                esbuild,
                "js/main.js",
                "--bundle",
                "--minify",
                "--format=esm",
                "--splitting",
                "--entry-names=[name]-[hash]",
                "--chunk-names=[name]-[hash]",
                "--legal-comments=inline",
                f"--outdir={out.resolve() / 'js'}",
            ],
            cwd=src,
            check=True,
        )
        (entry,) = (out / "js").glob("main-*.js")
        page = (src / "index.html").read_text(encoding="utf8")
        page = page.replace("js/main.js", "js/" + entry.name)
        # Inline the five small stylesheets. URLs now resolve from index.html.
        page = re.sub(
            r'<link rel="stylesheet" href="([^"]+)">',
            lambda m: (
                "<style>"
                + (src / m[1])
                .read_text(encoding="utf8")
                .replace("../assets/", "assets/")
                + "</style>"
            ),
            page,
        )
        page = page.replace(
            "</head>",
            '<link rel="preload" href="data/corpus.json" as="fetch" crossorigin>\n</head>',
        )
        page = page.replace(
            '<span id="footNote">',
            '<a href="./SCUT-Insight.html" download="SCUT-Insight.html">下载离线版 HTML</a><span id="footNote">',
        )
        (out / "index.html").write_text(page, encoding="utf8")
        (out / ".nojekyll").touch()
        (out / "snapshot.json").write_text(
            json.dumps(
                {
                    "corpus": meta["digest"],
                    "count": meta["count"],
                    "latest": meta["latest"],
                }
            )
            + "\n",
            encoding="utf8",
        )


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("out", type=Path)
    cli.add_argument("feed", type=Path)
    cli.add_argument("--esbuild", default="esbuild")
    args = cli.parse_args()
    publish_files(args.out, args.feed, args.esbuild)
