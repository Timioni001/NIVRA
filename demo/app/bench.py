"""Measures the three jobs on this machine and prints JSON. Each time is the best of three runs."""
import json
import sqlite3
import sys
import time
import tracemalloc

from shop.export import export_csv
from shop.recommend import baskets, similar_pairs
from shop.report import revenue_by_customer


class Discard:
    def write(self, text):
        return len(text)


def best(run, times=3):
    taken = []
    for _ in range(times):
        start = time.perf_counter()
        run()
        taken.append(time.perf_counter() - start)
    return round(min(taken) * 1000, 1)


def queries(db, run):
    seen = []
    db.set_trace_callback(seen.append)
    run()
    db.set_trace_callback(None)
    return len(seen)


def peak_kb(run):
    tracemalloc.start()
    run()
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return round(peak / 1024, 1)


def measure(path="shop.db"):
    db = sqlite3.connect(path)
    bought = baskets(db)
    return {
        "recommend_ms": best(lambda: similar_pairs(bought, 8)),
        "report_ms": best(lambda: revenue_by_customer(db)),
        "report_queries": queries(db, lambda: revenue_by_customer(db)),
        "export_ms": best(lambda: export_csv(db, Discard())),
        "export_peak_kb": peak_kb(lambda: export_csv(db, Discard())),
    }


if __name__ == "__main__":
    json.dump(measure(*sys.argv[1:2]), sys.stdout, indent=2)
    print()
