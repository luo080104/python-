"""Deterministic transport tests. No requests to SCUT and no real sleeps."""

import hashlib
import json
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

import requests

from scut_insight.collector import collect_articles, list_page_url
from scut_insight.downloader import ROBOTS_URL, NewsDownloader, StopBatch

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "data/raw"
LIST = (FIXTURES / "lists/list1.html").read_bytes()
DETAIL = (FIXTURES / "articles/c640a61176.html").read_bytes()
POLICY = b"Disallow: /previous/\n"
DENIED = b"<title>Access Denied</title><div class='wp_articlecontent'></div>"


def answer(data=b"", code=200, **headers):
    response = requests.Response()
    response.status_code = code
    response._content = data
    response.headers.update(headers)
    return response


class DownloadTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.raw = Path(folder.name)
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.client = stack.enter_context(
            patch("scut_insight.collector.create_session")
        ).return_value.__enter__.return_value
        self.sleep = stack.enter_context(patch("scut_insight.downloader.time.sleep"))

    def collect(self, replies, count=1, force=False):
        self.client.get.reset_mock()
        self.client.get.side_effect = replies
        return collect_articles(count, 5, 0, self.raw, skip_existing=not force)

    def test_byte_preservation_and_rate_floor(self):
        r = self.collect([answer(POLICY), answer(LIST), answer(DETAIL)])
        self.assertEqual([c.args[0] for c in self.sleep.call_args_list], [1.2, 1.2])
        self.assertEqual(
            [c.args[0] for c in self.client.get.call_args_list],
            [ROBOTS_URL, list_page_url(1), r["records"][0]["url"]],
        )
        for request in self.client.get.call_args_list:
            self.assertFalse(request.kwargs["allow_redirects"])
            self.assertTrue(request.kwargs["timeout"])
        self.assertEqual((self.raw / "lists/list1.html").read_bytes(), LIST)
        self.assertEqual((self.raw / r["records"][0]["html_path"]).read_bytes(), DETAIL)
        self.assertEqual(r["records"][0]["sha256"], hashlib.sha256(DETAIL).hexdigest())

    def test_robots_delay_and_detail_denial(self):
        r = self.collect(
            [
                answer(b"User-agent: *\nCrawl-delay: 4\nDisallow: /en/2026/"),
                answer(LIST),
            ]
        )
        self.sleep.assert_called_once_with(4)
        self.assertEqual(r["failures"][0]["stage"], "article")
        self.assertEqual(self.client.get.call_count, 2)

    def test_policy_not_available_or_denies(self):
        for policy in (
            answer(code=403),
            answer(code=429),
            answer(b"Disallow: /en/"),
            answer(b"<html>error</html>"),
            requests.Timeout(),
        ):
            with self.subTest(policy=policy):
                r = self.collect([policy])
                self.assertEqual(self.client.get.call_count, 1)
                self.assertTrue(r["aborted_reason"])
                self.assertFalse((self.raw / "collection_index.json").exists())

    def test_blocked_second_list_never_enters_articles(self):
        for code in (403, 429):
            with self.subTest(code=code):
                r = self.collect([answer(POLICY), answer(LIST), answer(code=code)], 13)
                self.assertEqual(r["saved_count"], 0)
                self.assertEqual(r["requests"][-1]["url"], list_page_url(2))
                self.assertEqual(self.client.get.call_count, 3)
                self.assertFalse((self.raw / "lists/list2.html").exists())
                self.assertEqual(r["failures"][0]["stage"], "list")

    def test_detail_pause_retry_after_and_manual_resume(self):
        r = self.collect(
            [
                answer(POLICY),
                answer(LIST),
                answer(DETAIL),
                answer(code=429, **{"Retry-After": "90"}),
            ],
            3,
        )
        self.assertEqual(r["requests"][-1]["retry_after"], "90")
        self.assertEqual(self.client.get.call_count, 4)
        self.assertEqual(r["saved_count"], 1)
        self.assertEqual(len(list((self.raw / "articles").glob("*.html"))), 1)
        self.assertEqual(
            json.loads(
                (self.raw / "collection_attempt.json").read_text(encoding="utf8")
            ),
            r,
        )
        self.assertFalse((self.raw / "collection_index.json").exists())
        second = self.collect([answer(POLICY), answer(LIST)])
        self.assertTrue(second["records"][0]["cached"])
        self.assertEqual(
            second["records"][0]["fetched_at"], r["records"][0]["fetched_at"]
        )
        self.assertEqual(self.client.get.call_count, 2)

    def test_failed_refresh_preserves_last_good_snapshot(self):
        self.collect([answer(POLICY), answer(LIST), answer(DETAIL)])
        snapshot = {p: p.read_bytes() for p in self.raw.rglob("*") if p.is_file()}
        for reply in (
            answer(code=403),
            answer(DENIED),
            answer(code=302, Location="https://example.org/"),
            answer(DETAIL, **{"Content-Type": "application/pdf"}),
            requests.Timeout(),
        ):
            with self.subTest(reply=reply):
                r = self.collect(
                    [answer(POLICY), answer(LIST + b"\r\n"), reply], 2, force=True
                )
                self.assertEqual(self.client.get.call_count, 3)
                self.assertTrue(r["aborted_reason"])
                for path, data in snapshot.items():
                    self.assertEqual(path.read_bytes(), data)

    def test_cache_corruption_causes_redownload(self):
        self.collect([answer(POLICY), answer(LIST), answer(DETAIL)])
        file = self.raw / "articles/c640a61176.html"
        file.write_bytes(DETAIL + b"corrupt")
        r = self.collect([answer(POLICY), answer(LIST), answer(DETAIL)])
        self.assertFalse(r["records"][0]["cached"])
        self.assertEqual(file.read_bytes(), DETAIL)

    def test_out_of_scope_and_stopped_instance_make_no_request(self):
        self.client.get.side_effect = [answer(POLICY)]
        batch = NewsDownloader(self.client, 2)
        batch.read_policy()
        for url in ("https://example.org/page.htm", list_page_url(1)):
            with self.assertRaises(StopBatch):
                batch.download(url)
        self.assertEqual(self.client.get.call_count, 1)

    def test_full_frozen_replay(self):
        index = json.loads(
            (FIXTURES / "collection_index.json").read_text(encoding="utf-8")
        )
        pages = [FIXTURES / f"lists/list{i}.html" for i in range(1, 6)]
        pages.extend(FIXTURES / row["html_path"] for row in index["records"])
        r = self.collect([answer(POLICY)] + [answer(p.read_bytes()) for p in pages], 60)
        self.assertEqual(r["saved_count"], 60)
        self.assertEqual(self.client.get.call_count, 66)
        self.assertEqual(self.sleep.call_count, 65)
        for p in pages:
            self.assertEqual(
                (self.raw / p.relative_to(FIXTURES)).read_bytes(), p.read_bytes()
            )


if __name__ == "__main__":
    unittest.main()
