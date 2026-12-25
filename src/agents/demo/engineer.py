"""
NIVRA's demonstration engineer.

A rule-based program, not a language model. It knows four ways to speed up the sample order report, checks with the
syntax tree that the slow pattern is really there, changes the code, and keeps the change only if the tests still pass.
Every number it reports is measured by the sample's own bench.py on the machine it runs on.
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


RULES = {
    "algorithm": ("shop/recommend.py", "similar_pairs", compares_all_pairs, "it scans one basket for every product of the other, for every pair", BITMASKS),
    "memory": ("shop/export.py", "export_csv", loads_everything, "it holds every row, every line and the joined text at once", STREAM),
    "database": ("shop/report.py", "revenue_by_customer", queries_in_a_loop, "it sends a query per customer, per order and per line", ONE_QUERY),
    "prefetch": ("shop/report.py", "revenue_by_customer", queries_in_a_loop, "it goes back to the database for every line", PREFETCH),
}


def rewrite(rule):
    path, name, matches, why, replacement = RULES[rule]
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
    """Runs the three jobs under cProfile and says which one costs the most."""
    import sqlite3

    sys.path.insert(0, os.getcwd())
    from bench import Discard
    from shop.export import export_csv
    from shop.recommend import baskets, similar_pairs
    from shop.report import revenue_by_customer

    db = sqlite3.connect("shop.db")
    bought = baskets(db)
    jobs = {"database": lambda: revenue_by_customer(db), "algorithm": lambda: similar_pairs(bought, 8), "memory": lambda: export_csv(db, Discard())}
    cost, text = {}, io.StringIO()
    for key, job in jobs.items():
        p = cProfile.Profile()
        p.runcall(job)
        stats = pstats.Stats(p, stream=text)
        cost[key] = stats.total_tt
        text.write(f"\n==== {RULES[key][1]}: {stats.total_tt * 1000:.1f} ms under the profiler\n")
        stats.sort_stats("cumulative").print_stats(6)
    with open(os.path.join(ARTIFACTS, "profile.txt"), "w") as f:
        f.write(text.getvalue())
    for key, seconds in sorted(cost.items(), key=lambda kv: -kv[1]):
        say(f"  {RULES[key][1]:<22} {seconds * 1000:8.1f} ms  {100 * seconds / sum(cost.values()):4.0f}%")
    return max(cost, key=cost.get)


METRICS = [("report_ms", "Report time", "ms"), ("recommend_ms", "Recommendation time", "ms"), ("export_ms", "Export time", "ms"), ("report_queries", "Report queries", ""), ("export_peak_kb", "Export peak memory", "KB")]
FOCUS = {"algorithm": "recommend_ms", "memory": "export_peak_kb", "database": "report_queries", "prefetch": "report_ms"}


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
        hot = profile()
        rule = "prefetch" if hot == "database" else hot
        say(f"{RULES[hot][1]} costs the most, so that is the one to change")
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
    metrics = [{"name": label, "before": before[key], "after": after[key], "unit": unit} for key, label, unit in METRICS]
    for m in metrics:
        say(f"  {m['name']:<22} {m['before']:>10} -> {m['after']:>10} {m['unit']}")
    key = FOCUS[rule]
    label, unit = next((label, unit) for k, label, unit in METRICS if k == key)
    summary = f"{RULES[rule][1]} rewritten. {label} went from {before[key]:g} to {after[key]:g} {unit}".strip() + "."
    with open(RESULT, "w") as f:
        json.dump({"summary": summary, "tests": counted, "metrics": metrics}, f, indent=2)
    say(summary)


main()
