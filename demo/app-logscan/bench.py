"""Measures the three jobs on this machine and prints JSON. Each time is the best of three runs."""
import json
import sys
import time
import tracemalloc

from logscan.count import count_by_code
from logscan.report import write_report
from logscan.top import top_paths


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


def peak_kb(run):
    tracemalloc.start()
    run()
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return round(peak / 1024, 1)


def measure(path="access.log"):
    return {
        "count_ms": best(lambda: count_by_code(path)),
        "top_ms": best(lambda: top_paths(path, 10)),
        "report_ms": best(lambda: write_report(path, Discard())),
        "report_peak_kb": peak_kb(lambda: write_report(path, Discard())),
    }


def jobs():
    """(label, job) per job, for the profiler playbook."""
    return {
        "count": ("count_by_code", lambda: count_by_code("access.log")),
        "top": ("top_paths", lambda: top_paths("access.log", 10)),
        "report": ("write_report", lambda: write_report("access.log", Discard())),
    }


# Which playbook fixes each job, for the profiler playbook.
PROFILE_MAP = {"count": "database", "top": "algorithm", "report": "memory"}


if __name__ == "__main__":
    json.dump(measure(*sys.argv[1:2]), sys.stdout, indent=2)
    print()
