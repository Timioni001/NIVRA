"""Revenue per customer."""


def revenue_by_customer(db):
    """Rows of (customer id, name, orders, cents), highest revenue first, then by id."""
    rows = []
    for customer_id, name in db.execute("select id, name from customers").fetchall():
        orders = db.execute("select id from orders where customer_id = ?", (customer_id,)).fetchall()
        cents = 0
        for (order_id,) in orders:
            for product_id, quantity in db.execute("select product_id, quantity from lines where order_id = ?", (order_id,)).fetchall():
                (price,) = db.execute("select cents from products where id = ?", (product_id,)).fetchone()
                cents += price * quantity
        rows.append((customer_id, name, len(orders), cents))
    rows.sort(key=lambda row: (-row[3], row[0]))
    return rows
