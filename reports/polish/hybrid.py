"""Measure the public diagnostic cases against a local server with E5 enabled."""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen


def evaluate(base):
    rows = []
    for group in ["questions", "transfer"]:
        cases = Path(__file__).with_name(group + ".json")
        for q, aid, evidence in json.loads(cases.read_text(encoding="utf-8")):
            params = urlencode({"q": q, "method": "hybrid"})
            with urlopen(
                base.rstrip("/") + "/api/search?" + params, timeout=60
            ) as reply:
                res = json.load(reply)
            assert res["method"] == "hybrid", "E5 unavailable"
            hit = next(iter(res["results"]), {})
            text = (hit.get("excerpt") or {}).get("text", "")
            matched = hit.get("article_id") == aid
            rows.append(
                dict(
                    q=q,
                    article=matched,
                    first=hit.get("article_id"),
                    quote=matched and evidence in text,
                    text=text,
                )
            )
    return dict(
        count=len(rows),
        first=sum(r["article"] for r in rows),
        quote=sum(r["quote"] for r in rows),
        rows=rows,
    )


if __name__ == "__main__":
    print(json.dumps(evaluate(sys.argv[1]), ensure_ascii=False, indent=2))
