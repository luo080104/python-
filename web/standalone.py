"""Build an independently hostable ZIP, without an update dependency on GitHub."""

import argparse
import shutil
from pathlib import Path

from web.build import build


def standalone(out, feed):
    build(out, feed)
    js = out / "js"
    (js / "feed.mjs").unlink()
    (js / "search.mjs").rename(js / "search.js")
    api = js / "api.js"
    text = api.read_text(encoding="utf8").replace("./search.mjs", "./search.js")
    api.write_text(text.replace("./feed.mjs", "./local.js"), encoding="utf8")
    (js / "local.js").write_text(
        "export const previous=async snapshot=>snapshot, newer=previous;\n"
        'export function newerSample(){throw Error("本地快照没有此报道");}\n',
        encoding="utf8",
    )
    return shutil.make_archive(str(out) + "-static", "zip", out)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("out", type=Path)
    cli.add_argument("feed", type=Path, nargs="?")
    args = cli.parse_args()
    print(standalone(args.out, args.feed))
