"""Checkout of the Spokewise web shop."""


class Cart:
    def __init__(self, prices):
        self.prices = prices

    def total(self):
        return sum(self.prices)


class PaymentGateway:
    def charge(self, amount):
        return {"status": "paid", "amount": amount}


class OrderStore:
    def __init__(self):
        self.orders = []

    def save(self, order):
        self.orders.append(order)


def checkout(cart, gateway, store):
    amount = cart.total()
    receipt = gateway.charge(amount)
    order = {"amount": amount, "receipt": receipt}
    store.save(order)
    return order
