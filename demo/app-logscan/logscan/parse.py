"""One line of the web-server access log, split into its fields."""

def parse_line(line):
    """Splits one access-log line into (ip, method, path, code, size)."""
    ip = line.split(" ", 1)[0]
    quoted = line.split('"')
    method, path = quoted[1].split()[:2]
    code, size = quoted[2].split()[:2]
    return ip, method, path, int(code), int(size)
