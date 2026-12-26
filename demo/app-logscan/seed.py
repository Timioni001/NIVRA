"""Makes access.log with the same lines every time."""
import os
import random

LINES = 20000


def seed(path="access.log"):
    if os.path.exists(path):
        os.remove(path)
    r = random.Random(11)
    ips = [f"203.0.113.{i}" for i in range(1, 201)] + [f"198.51.100.{i}" for i in range(1, 101)]
    paths = ["/", "/index", "/checkout", "/guides/websites-with-ai", "/guides/ai-automation"] + [
        f"/products/{i}" for i in range(1, 31)
    ] + [f"/templates/{i}" for i in range(1, 13)]
    codes = [200] * 80 + [404] * 8 + [301] * 5 + [500] * 4 + [403] * 3
    methods = ["GET"] * 9 + ["POST"]
    with open(path, "w") as f:
        for _ in range(LINES):
            f.write(
                f'{r.choice(ips)} - - [12/Jan/2026:{r.randint(0, 23):02d}:{r.randint(0, 59):02d}:{r.randint(0, 59):02d} +0000] '
                f'"{r.choice(methods)} {r.choice(paths)} HTTP/1.1" {r.choice(codes)} {r.randrange(200, 20000)}\n'
            )


if __name__ == "__main__":
    seed(*__import__("sys").argv[1:2])
