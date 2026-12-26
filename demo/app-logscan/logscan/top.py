"""The most requested paths in the log."""

from .parse import parse_line


def top_paths(path, n):
    """The n most requested paths, most requested first, ties broken by path."""
    paths = set()
    with open(path) as f:
        for line in f:
            paths.add(parse_line(line)[2])
    counted = []
    for p in paths:
        total = 0
        with open(path) as f:
            for line in f:
                if parse_line(line)[2] == p:
                    total += 1
        counted.append((-total, p))
    counted.sort()
    return [p for _, p in counted[:n]]
