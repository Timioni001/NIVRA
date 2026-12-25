"""Which customers buy the same things."""


def baskets(db):
    """Every product a customer ever bought, by customer id."""
    found = {}
    for customer_id, product_id in db.execute("select o.customer_id, l.product_id from orders o join lines l on l.order_id = o.id"):
        found.setdefault(customer_id, set()).add(product_id)
    return {customer_id: sorted(products) for customer_id, products in found.items()}


def similar_pairs(bought, shared):
    """Pairs (a, b) with a < b that have at least `shared` products in common, in order."""
    pairs = []
    for a in bought:
        for b in bought:
            if a >= b:
                continue
            common = 0
            for product in bought[a]:
                if product in bought[b]:
                    common += 1
            if common >= shared:
                pairs.append((a, b))
    return sorted(pairs)
