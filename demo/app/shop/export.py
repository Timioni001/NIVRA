"""Order lines as CSV."""

QUERY = "select o.id, o.day, c.name, p.name, l.quantity, l.quantity * p.cents from orders o join customers c on c.id = o.customer_id join lines l on l.order_id = o.id join products p on p.id = l.product_id order by o.id, p.id"
HEADER = "order,day,customer,product,quantity,cents\n"


def export_csv(db, out):
    """Writes every order line to `out` and returns how many there were."""
    rows = db.execute(QUERY).fetchall()
    lines = []
    for row in rows:
        lines.append(",".join(str(value) for value in row) + "\n")
    text = HEADER + "".join(lines)
    out.write(text)
    return len(rows)
