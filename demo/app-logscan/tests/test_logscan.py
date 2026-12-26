import io
import os
import tempfile
import unittest
from collections import Counter

from seed import seed
from logscan.count import count_by_code
from logscan.parse import parse_line
from logscan.report import write_report
from logscan.top import top_paths


def reference(path):
    with open(path) as f:
        parsed = [parse_line(line) for line in f]
    return parsed


SMALL = [
    '203.0.113.1 - - [12/Jan/2026:10:00:01 +0000] "GET /index HTTP/1.1" 200 100\n',
    '203.0.113.2 - - [12/Jan/2026:10:00:02 +0000] "GET /products/1 HTTP/1.1" 200 200\n',
    '203.0.113.1 - - [12/Jan/2026:10:00:03 +0000] "GET /index HTTP/1.1" 404 300\n',
    '198.51.100.9 - - [12/Jan/2026:10:00:04 +0000] "GET /products/1 HTTP/1.1" 500 400\n',
    '203.0.113.1 - - [12/Jan/2026:10:00:05 +0000] "POST /checkout HTTP/1.1" 200 500\n',
]


class Logscan(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.path = os.path.join(cls.dir.name, "access.log")
        seed(cls.path)
        with open(cls.path) as f:
            cls.lines = f.readlines()

    @classmethod
    def tearDownClass(cls):
        cls.dir.cleanup()

    def test_count_adds_up(self):
        counts = count_by_code(self.path)
        self.assertEqual(sum(counts.values()), len(self.lines))
        self.assertEqual(set(counts), {200, 301, 403, 404, 500})

    def test_count_matches_a_plain_counter(self):
        want = Counter(parse_line(line)[3] for line in self.lines)
        self.assertEqual(count_by_code(self.path), dict(want))

    def test_top_paths_by_hand(self):
        with tempfile.NamedTemporaryFile("w", suffix=".log", delete=False) as f:
            f.writelines(SMALL)
            small = f.name
        try:
            self.assertEqual(top_paths(small, 2), ["/index", "/products/1"])
            self.assertEqual(top_paths(small, 3), ["/index", "/products/1", "/checkout"])
        finally:
            os.unlink(small)

    def test_top_paths_match_a_plain_counter(self):
        want = Counter(parse_line(line)[2] for line in self.lines)
        ranked = sorted(want.items(), key=lambda kv: (-kv[1], kv[0]))
        self.assertEqual(top_paths(self.path, 10), [p for p, _ in ranked[:10]])

    def test_report_has_every_line_in_order(self):
        out = io.StringIO()
        self.assertEqual(write_report(self.path, out), len(self.lines))
        got = out.getvalue().splitlines()
        self.assertEqual(len(got), len(self.lines))
        for line, row in zip(self.lines, got):
            ip, _method, p, code, _size = parse_line(line)
            self.assertEqual(row, f"{ip} {code} {p}")

    def test_report_empty_log(self):
        with tempfile.NamedTemporaryFile("w", suffix=".log", delete=False) as f:
            empty = f.name
        try:
            self.assertEqual(write_report(empty, io.StringIO()), 0)
        finally:
            os.unlink(empty)


if __name__ == "__main__":
    unittest.main()
