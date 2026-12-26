"""Counts log lines per HTTP status code."""

from .parse import parse_line


def count_by_code(path):
    """Counts log lines per HTTP status code, as a dict {code: lines}."""
    codes = set()
    with open(path) as f:
        for line in f:
            codes.add(parse_line(line)[3])
    counts = {}
    for code in codes:
        total = 0
        with open(path) as f:
            for line in f:
                if parse_line(line)[3] == code:
                    total += 1
        counts[code] = total
    return counts
