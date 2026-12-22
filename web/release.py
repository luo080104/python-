"""Build the two public readers from one verified snapshot. Does not publish."""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from web.pages import publish_files

ROOT = Path(__file__).resolve().parents[1]
FUSION = ROOT / "fusion"
FEED = ROOT / "snapshots" / "117"


def build_release(out: Path, esbuild: str):
    if out.exists():
        raise FileExistsError(f"Choose a new directory: {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as stage:
        site = Path(stage) / "pages"
        publish_files(site, FEED, esbuild)
        corpus = json.loads((site / "data/corpus.json").read_bytes())
        fusion = json.loads((FUSION / "src/news.json").read_bytes())
        if any(corpus[k] != fusion[k] for k in ("articles", "corpus_sha256")):
            raise ValueError("Readers must use the same articles and passage IDs")
        subprocess.run([sys.executable, "fusion/tools/offline.py"], cwd=ROOT, check=True)
        folder = site / "fusion"
        # Exclude any leftover files from local experiments.
        folder.mkdir()
        shutil.copyfile(FUSION / "build/site/index.html", folder / "index.html")
        (folder / "art").mkdir()
        html = (folder / "index.html").read_text(encoding="utf-8")
        for asset in sorted((FUSION / "src/art").iterdir()):
            relative = "art/" + asset.name
            if asset.is_file() and relative in html:
                shutil.copyfile(asset, folder / relative)
        shutil.copy(FUSION / "release/SCUT-Insight-Fusion.zip", folder)
        files = sorted(p for p in folder.rglob("*") if p.is_file())
        lines = [f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(folder).as_posix()}\n" for p in files]
        (folder / "SHA256SUMS.txt").write_bytes("".join(lines).encode("utf-8"))
        site.rename(out)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("out", type=Path)
    cli.add_argument("--esbuild", default="esbuild")
    args = cli.parse_args()
    build_release(args.out.resolve(), args.esbuild)
