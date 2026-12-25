import io
import os
import sqlite3
import tempfile
import unittest

from seed import seed
from shop.export import HEADER, export_csv
from shop.recommend import baskets, similar_pairs
from shop.report import revenue_by_customer


class Shop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        path = os.path.join(cls.dir.name, "shop.db")
        seed(path)
        cls.db = sqlite3.connect(path)

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.dir.cleanup()

    def test_revenue_adds_up(self):
        (total,) = self.db.execute("select sum(l.quantity * p.cents) from lines l join products p on p.id = l.product_id").fetchone()
        self.assertEqual(sum(row[3] for row in revenue_by_customer(self.db)), total)

    def test_revenue_counts_every_order_once(self):
        (orders,) = self.db.execute("select count(*) from orders").fetchone()
        self.assertEqual(sum(row[2] for row in revenue_by_customer(self.db)), orders)

    def test_revenue_is_sorted_and_keeps_customers_without_orders(self):
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            create table customers (id integer primary key, name text, city text);
            create table products (id integer primary key, name text, cents integer);
            create table orders (id integer primary key, customer_id integer, day text);
            create table lines (order_id integer, product_id integer, quantity integer);
            insert into customers values (1,'Ada','Oslo'),(2,'Bo','Lima'),(3,'Cy','Pune');
            insert into products values (1,'Pen',100),(2,'Ink',250);
            insert into orders values (1,2,'2026-01-01'),(2,2,'2026-01-02'),(3,1,'2026-01-03');
            insert into lines values (1,1,2),(1,2,1),(2,1,1),(3,2,1);
            """
        )
        self.assertEqual(revenue_by_customer(db), [(2, "Bo", 2, 550), (1, "Ada", 1, 250), (3, "Cy", 0, 0)])

    def test_similar_pairs_by_hand(self):
        bought = {1: [1, 2, 3], 2: [2, 3, 4], 3: [9], 4: [1, 2, 3, 4]}
        self.assertEqual(similar_pairs(bought, 2), [(1, 2), (1, 4), (2, 4)])
        self.assertEqual(similar_pairs(bought, 3), [(1, 4), (2, 4)])

    def test_similar_pairs_match_a_plain_count(self):
        bought = baskets(self.db)
        some = {k: bought[k] for k in list(bought)[:60]}
        want = [(a, b) for a in sorted(some) for b in sorted(some) if a < b and len(set(some[a]) & set(some[b])) >= 8]
        self.assertEqual(similar_pairs(some, 8), want)

    def test_export_has_every_line_in_order(self):
        out = io.StringIO()
        (lines,) = self.db.execute("select count(*) from lines").fetchone()
        self.assertEqual(export_csv(self.db, out), lines)
        text = out.getvalue()
        self.assertTrue(text.startswith(HEADER))
        ids = [int(row.split(",")[0]) for row in text.splitlines()[1:]]
        self.assertEqual(len(ids), lines)
        self.assertEqual(ids, sorted(ids))


if __name__ == "__main__":
    unittest.main()
