"""Makes shop.db with the same rows every time."""
import os
import random
import sqlite3
import sys

CUSTOMERS, PRODUCTS, ORDERS = 220, 60, 1400


def seed(path="shop.db"):
    if os.path.exists(path):
        os.remove(path)
    r = random.Random(7)
    db = sqlite3.connect(path)
    db.executescript(
        """
        create table customers (id integer primary key, name text not null, city text not null);
        create table products (id integer primary key, name text not null, cents integer not null);
        create table orders (id integer primary key, customer_id integer not null, day text not null);
        create table lines (order_id integer not null, product_id integer not null, quantity integer not null);
        """
    )
    cities = ["Lagos", "Oslo", "Lima", "Pune", "Porto"]
    db.executemany("insert into customers values (?,?,?)", [(i, f"Customer {i}", r.choice(cities)) for i in range(1, CUSTOMERS + 1)])
    db.executemany("insert into products values (?,?,?)", [(i, f"Product {i}", r.randrange(99, 9900)) for i in range(1, PRODUCTS + 1)])
    db.executemany("insert into orders values (?,?,?)", [(i, r.randint(1, CUSTOMERS), f"2026-{r.randint(1, 12):02d}-{r.randint(1, 28):02d}") for i in range(1, ORDERS + 1)])
    db.executemany(
        "insert into lines values (?,?,?)",
        [(o, p, r.randint(1, 4)) for o in range(1, ORDERS + 1) for p in r.sample(range(1, PRODUCTS + 1), r.randint(1, 5))],
    )
    db.commit()
    db.close()


if __name__ == "__main__":
    seed(*sys.argv[1:2])
