"""Export the frozen classroom snapshot and index settings for a buildless static host."""

import json
import shutil
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from scut_insight.app import create_app
from scut_insight.excerpts import sentence_spans
from scut_insight.retrieval import _OUTCOME, _RESEARCH_WORDS, QUERY_EXPAND, STOPWORDS

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT / "frontend"


def build(out):
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError("Use an empty output directory.")
    for name in ("css", "js", "vendor", "assets"):
        shutil.copytree(UI / name, out / name)
    (out / "studio").mkdir()
    shutil.copy(UI / "studio/art.js", out / "studio")
    (out / "data").mkdir()

    def save(name, data):
        (out / "data" / (name + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
        )

    with TestClient(create_app(read_only=True)) as client:
        corpus = client.get("/api/corpus").raise_for_status().json()
        articles = corpus["articles"]
        if len(articles) != 60 or corpus["corpus_version"] != "scut-2026-12-10-v2":
            raise ValueError("Only export the original public snapshot")
        corpus["index"] = {
            "stop": sorted(STOPWORDS),
            "expand": QUERY_EXPAND,
            "research": sorted(_RESEARCH_WORDS),
            "outcomes": [
                a["article_id"]
                for a in articles
                if _OUTCOME.search(a["title"] + " " + a["passages"][0]["text"][:650])
            ],
            "spans": {
                p["passage_id"]: sentence_spans(p["text"])
                for a in articles
                for p in a["passages"]
            },
        }
        save("corpus", corpus)
        for a in articles:
            aid = a["article_id"]
            raw = client.get(f"/api/articles/{aid}/raw").raise_for_status().json()
            save(
                aid,
                {
                    k: raw[k]
                    for k in (
                        "date_source",
                        "raw_html_length",
                        "raw_html_start",
                        "raw_html_excerpt",
                        "parser_version",
                        "cleaner_comparison",
                    )
                },
            )

    html = (UI / "index.html").read_text(encoding="utf8")
    html = (
        html[: html.index("<!-- 接真实")]
        + (
            '<meta name="description" content="搜索 60 篇华工英文报道，核对原句，按主题和月份浏览。课程项目，非官方网站。">\n'
        )
        + html[html.index("<title>") :]
    )
    html = html.replace(">导入新闻</button>", ">新闻来源</button>")
    html = html.replace("导入与核对", "清洗与核对").replace(
        "导入本地 HTML，核对清洗后的原句和日期。", "核对新闻快照、清洗后的原句和日期。"
    )
    (out / "index.html").write_text(html, encoding="utf8")
    main = (UI / "js/main.js").read_text(encoding="utf8")
    main = main.replace("真实语料 · ", "浏览器本地检索 · ").replace(
        "检查后端是否启动，或稍后重试。", "请刷新页面重试。"
    )
    main = main.replace(
        "未配置生成服务。以下是相关原文摘录，点击核对上下文。",
        "以下摘录来自报道原文，点击核对上下文。",
    )
    main = (
        main[: main.index("    const exitStub =")]
        + "    const extraBar = false;\n"
        + main[
            main.index(
                "    $('askBox').replaceChildren", main.index("    const exitStub =")
            ) :
        ]
    )
    (out / "js/main.js").write_text(main, encoding="utf8")
    for name in ("api.js", "search.mjs"):
        shutil.copy(ROOT / "web" / name, out / "js")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
