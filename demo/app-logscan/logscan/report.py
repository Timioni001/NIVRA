"""Writes a short report line per log line."""

from .parse import parse_line


def write_report(path, out):
    """Writes one 'ip code path' line per log line to `out`, returns how many."""
    with open(path) as f:
        lines = f.readlines()
    rows = []
    for line in lines:
        ip, _method, p, code, _size = parse_line(line)
        rows.append(f"{ip} {code} {p}")
    out.write("\n".join(rows) + "\n")
    return len(rows)
