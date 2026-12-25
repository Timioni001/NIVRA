# Orderbook

A small order report on SQLite. It is correct and slow in four different ways, which is what the NIVRA demo needs:

- `recommend.py` compares every pair of customers' baskets.
- `export.py` builds the whole export in memory before it writes the first line.
- `report.py` asks the database once per customer and once per order.
- Nothing measures where the time goes.

    python3 seed.py             # makes shop.db, always with the same rows
    python3 -m unittest -v      # behaviour that any change has to keep
    python3 bench.py            # time, peak memory and query counts, as JSON
