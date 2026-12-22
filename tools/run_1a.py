"""Offline test runner by default. Only --live contacts the official site."""

import argparse
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def main():
    parser = argparse.ArgumentParser(description="SCUT Insight 1A")
    parser.add_argument(
        "--live",
        type=int,
        choices=range(1, 61),
        metavar="N",
        help="download 1 to 60 articles into build/live-N",
    )
    args = parser.parse_args()
    if args.live is None:
        print("Offline verification only. No website requests.", flush=True)
        suite = unittest.defaultTestLoader.discover(
            str(ROOT / "tests"), "test_download_1a.py"
        )
        result = unittest.TextTestRunner(verbosity=2).run(suite)
        return 0 if result.wasSuccessful() else 1

    from scut_insight.collector import collect_articles

    output = ROOT / "build" / f"live-{args.live}"
    result = collect_articles(
        max_articles=args.live, raw_dir=output, delay_seconds=2.0, on_progress=print
    )
    for record in result["requests"]:
        print(record["status_code"], record["url"])
    if result["aborted_reason"]:
        print("STOP:", result["aborted_reason"])
        print("Check site policy and Retry-After before manual restart.")
        print(output / "collection_attempt.json")
        return 1
    print("Saved:", result["saved_count"], output / "collection_index.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
