"""
NIVRA's demonstration engineer.

A rule-based program, not a language model. It knows four ways to speed up a slow sample app, checks with the
syntax tree that the slow pattern is really there, changes the code, and keeps the change only if the tests still pass.
Every number it reports is measured by the sample's own bench.py on the machine it runs on.
It works on two sample apps: the Orderbook order report (shop/*.py) and the Logscan access-log analyser
(logscan/*.py). It detects which one it is in by the files present, so the same four playbook names mean the
right fix in each project.
"""
import ast
import cProfile
import io
import json
import os
import pstats
import re
import subprocess
import sys

ARTIFACTS = os.environ.get("NIVRA_ARTIFACTS", "artifacts")
RESULT = os.environ.get("NIVRA_RESULT", os.path.join(ARTIFACTS, "result.json"))

BITMASKS = '''def similar_pairs(bought, shared):
    """Pairs (a, b) with a < b that have at least `shared` products in common, in order."""
    # One integer per basket with a bit per product: an AND and a popcount compare two baskets.
    masks = [(customer, sum(1 << product for product in products)) for customer, products in sorted(bought.items())]
    pairs = []
    for i, (a, mask) in enumerate(masks):
        for b, other in masks[i + 1 :]:
            if (mask & other).bit_count() >= shared:
                pairs.append((a, b))
    return pairs
'''

STREAM = '''def export_csv(db, out):
    """Writes every order line to `out` and returns how many there were."""
    out.write(HEADER)
    count = 0
    # Rows go out as the database produces them, so memory stays flat however long the export is.
    for row in db.execute(QUERY):
        out.write(",".join(map(str, row)) + "\\n")
        count += 1
    return count
'''

ONE_QUERY = '''def revenue_by_customer(db):
    """Rows of (customer id, name, orders, cents), highest revenue first, then by id."""
    return db.execute(
        """
        select c.id, c.name, count(distinct o.id), coalesce(sum(l.quantity * p.cents), 0) as cents
        from customers c
        left join orders o on o.customer_id = c.id
        left join lines l on l.order_id = o.id
        left join products p on p.id = l.product_id
        group by c.id
        order by cents desc, c.id
        """
    ).fetchall()
'''

PREFETCH = '''def revenue_by_customer(db):
    """Rows of (customer id, name, orders, cents), highest revenue first, then by id."""
    # Each table is read once. The joins are dictionary lookups.
    prices = dict(db.execute("select id, cents from products"))
    owner = dict(db.execute("select id, customer_id from orders"))
    orders, cents = {}, {}
    for customer_id in owner.values():
        orders[customer_id] = orders.get(customer_id, 0) + 1
    for order_id, product_id, quantity in db.execute("select order_id, product_id, quantity from lines"):
        customer_id = owner[order_id]
        cents[customer_id] = cents.get(customer_id, 0) + prices[product_id] * quantity
    rows = [(i, name, orders.get(i, 0), cents.get(i, 0)) for i, name in db.execute("select id, name from customers")]
    rows.sort(key=lambda row: (-row[3], row[0]))
    return rows
'''

SINGLE_PASS = '''def count_by_code(path):
    """Counts log lines per HTTP status code, as a dict {code: lines}."""
    from collections import Counter

    # One pass over the file, however many codes there are.
    counts = Counter()
    with open(path) as f:
        for line in f:
            counts[parse_line(line)[3]] += 1
    return dict(counts)
'''

COUNTER_TOP = '''def top_paths(path, n):
    """The n most requested paths, most requested first, ties broken by path."""
    from collections import Counter

    # One pass to count, then sort once: the count is the work, not the comparison.
    counts = Counter()
    with open(path) as f:
        for line in f:
            counts[parse_line(line)[2]] += 1
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [p for p, _ in ranked[:n]]
'''

STREAM_REPORT = '''def write_report(path, out):
    """Writes one 'ip code path' line per log line to `out`, returns how many."""
    # Rows go out as the file produces them, so memory stays flat however long the log is.
    count = 0
    with open(path) as f:
        for line in f:
            ip, _method, p, code, _size = parse_line(line)
            out.write(f"{ip} {code} {p}\\n")
            count += 1
    return count
'''


def say(text):
    print(text, flush=True)


def calls(node, name):
    return [n for n in ast.walk(node) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == name]


def loops(node):
    return [n for n in ast.walk(node) if isinstance(n, ast.For)]


def compares_all_pairs(function):
    return any(sum(isinstance(x, ast.For) for x in ast.walk(loop)) >= 3 for loop in loops(function))


def queries_in_a_loop(function):
    return any(calls(statement, "execute") for loop in loops(function) for statement in loop.body)


def loads_everything(function):
    return bool(calls(function, "fetchall")) and bool(calls(function, "append"))


def opens_file_in_loop(function):
    return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "open" for loop in loops(function) for n in ast.walk(loop))


def loads_all_lines(function):
    return bool(calls(function, "readlines")) and bool(calls(function, "append"))


def is_logscan():
    """True when this workdir holds the Logscan sample app rather than Orderbook."""
    return os.path.exists("logscan/top.py")


ORDERBOOK_RULES = {
    "algorithm": ("shop/recommend.py", "similar_pairs", compares_all_pairs, "it scans one basket for every product of the other, for every pair", BITMASKS),
    "memory": ("shop/export.py", "export_csv", loads_everything, "it holds every row, every line and the joined text at once", STREAM),
    "database": ("shop/report.py", "revenue_by_customer", queries_in_a_loop, "it sends a query per customer, per order and per line", ONE_QUERY),
    "prefetch": ("shop/report.py", "revenue_by_customer", queries_in_a_loop, "it goes back to the database for every line", PREFETCH),
}

LOGSCAN_RULES = {
    "algorithm": ("logscan/top.py", "top_paths", opens_file_in_loop, "it reads the whole file once per distinct path", COUNTER_TOP),
    "memory": ("logscan/report.py", "write_report", loads_all_lines, "it holds every line and the joined text at once", STREAM_REPORT),
    "database": ("logscan/count.py", "count_by_code", opens_file_in_loop, "it reads the whole file once per status code", SINGLE_PASS),
}


def rules():
    """The rules for the sample app in this workdir."""
    return LOGSCAN_RULES if is_logscan() else ORDERBOOK_RULES


def focus():
    """The headline metric per playbook, for the sample app in this workdir."""
    if is_logscan():
        return {"algorithm": "top_ms", "memory": "report_peak_kb", "database": "count_ms"}
    return {"algorithm": "recommend_ms", "memory": "export_peak_kb", "database": "report_queries", "prefetch": "report_ms"}


def rewrite(rule):
    path, name, matches, why, replacement = rules()[rule]
    with open(path) as f:
        source = f.read()
    function = next((n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == name), None)
    if function is None or not matches(function):
        sys.exit(f"{path} has no {name} with the pattern this playbook fixes. Nothing was changed.")
    say(f"Found it in {path}:{function.lineno}. {name} is slow because {why}.")
    lines = source.splitlines(keepends=True)
    with open(path, "w") as f:
        f.write("".join(lines[: function.lineno - 1]) + replacement + "".join(lines[function.end_lineno :]))
    say(f"Rewrote {name}.")


def tests():
    run = subprocess.run([sys.executable, "-m", "unittest", "-v"], capture_output=True, text=True)
    with open(os.path.join(ARTIFACTS, "test-report.txt"), "w") as f:
        f.write(run.stderr)
    total = int(re.search(r"Ran (\d+) test", run.stderr).group(1)) if "Ran " in run.stderr else 0
    failed = sum(int(n) for n in re.findall(r"(?:failures|errors)=(\d+)", run.stderr))
    for line in run.stderr.splitlines():
        if line.endswith((" ok", " FAIL", " ERROR")) or " ... ok" in line:
            say("  " + line)
    return {"passed": total - failed, "failed": failed, "total": total}, run.returncode == 0


def bench():
    return json.loads(subprocess.run([sys.executable, "bench.py"], capture_output=True, text=True, check=True).stdout)


def profile():
    """Runs the three jobs under cProfile, says which one costs the most, and returns the playbook that fixes it."""
    import sqlite3

    sys.path.insert(0, os.getcwd())
    import bench as benchmod
    from bench import Discard

    jobs = getattr(benchmod, "jobs", None)
    if jobs is None:
        # Orderbook: the three jobs are fixed, and the database fix is the prefetch rewrite.
        from shop.export import export_csv
        from shop.recommend import baskets, similar_pairs
        from shop.report import revenue_by_customer

        db = sqlite3.connect("shop.db")
        bought = baskets(db)
        labelled = {
            "database": ("revenue_by_customer", lambda: revenue_by_customer(db)),
            "algorithm": ("similar_pairs", lambda: similar_pairs(bought, 8)),
            "memory": ("export_csv", lambda: export_csv(db, Discard())),
        }
        fix = {"database": "prefetch", "algorithm": "algorithm", "memory": "memory"}
    else:
        # Any other sample app: bench.py describes its jobs and which playbook fixes each.
        labelled = {key: (label, job) for key, (label, job) in jobs().items()}
        fix = getattr(benchmod, "PROFILE_MAP", {})
    cost, text = {}, io.StringIO()
    for key, (label, job) in labelled.items():
        p = cProfile.Profile()
        p.runcall(job)
        stats = pstats.Stats(p, stream=text)
        cost[key] = stats.total_tt
        text.write(f"\n==== {label}: {stats.total_tt * 1000:.1f} ms under the profiler\n")
        stats.sort_stats("cumulative").print_stats(6)
    with open(os.path.join(ARTIFACTS, "profile.txt"), "w") as f:
        f.write(text.getvalue())
    for key, seconds in sorted(cost.items(), key=lambda kv: -kv[1]):
        say(f"  {labelled[key][0]:<22} {seconds * 1000:8.1f} ms  {100 * seconds / sum(cost.values()):4.0f}%")
    hot = max(cost, key=cost.get)
    return fix.get(hot, hot)


# Labels and units for every metric any sample app's bench.py reports. The result keeps only the keys
# the app actually measured, so each app reports its own metrics.
LABELS = {
    "report_ms": ("Report time", "ms"),
    "recommend_ms": ("Recommendation time", "ms"),
    "export_ms": ("Export time", "ms"),
    "report_queries": ("Report queries", ""),
    "export_peak_kb": ("Export peak memory", "KB"),
    "count_ms": ("Count by code", "ms"),
    "top_ms": ("Top paths", "ms"),
    "report_peak_kb": ("Report peak memory", "KB"),
}


def main():
    playbook = sys.argv[1]
    os.makedirs(ARTIFACTS, exist_ok=True)
    task = open(os.environ["NIVRA_TASK_FILE"]).read().strip() if os.environ.get("NIVRA_TASK_FILE") else ""
    say(f"Branch {os.environ.get('NIVRA_BRANCH', '-')}, {playbook} playbook")
    if task:
        say(f"Task: {task}")
    say("Measuring the code as it is")
    before = bench()
    rule = playbook
    if playbook == "profile":
        say("Profiling the three jobs")
        rule = profile()
        say(f"{rules()[rule][1]} costs the most, so that is the one to change")
    rewrite(rule)
    say("Running the tests")
    counted, green = tests()
    say(f"{counted['passed']} of {counted['total']} tests passed")
    if not green:
        with open(RESULT, "w") as f:
            json.dump({"summary": "The change broke the tests.", "tests": counted}, f)
        sys.exit(1)
    say("Measuring again")
    after = bench()
    metrics = [{"name": LABELS[key][0], "before": before[key], "after": after[key], "unit": LABELS[key][1]} for key in before if key in LABELS]
    for m in metrics:
        say(f"  {m['name']:<22} {m['before']:>10} -> {m['after']:>10} {m['unit']}")
    key = focus()[rule]
    label, unit = LABELS[key]
    summary = f"{rules()[rule][1]} rewritten. {label} went from {before[key]:g} to {after[key]:g} {unit}".strip() + "."
    with open(RESULT, "w") as f:
        json.dump({"summary": summary, "tests": counted, "metrics": metrics}, f, indent=2)
    say(summary)


main()
