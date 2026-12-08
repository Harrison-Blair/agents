# Checkout design

The diagrams in this file describe `v3-code.py`.

## Flow

```mermaid
flowchart LR
  checkout -->|total| Cart
  checkout -->|charge| PaymentGateway
  checkout --> OrderStore
  checkout -->|score| FraudCheck
```

## Cart summary

```text
┌──────────────────┐
│ 🛒 Cart total     │
│ sum of prices    │
└──────────────────┘
```

## Order result

```text
+-----------------+
| checkout()      |
| returns order   |
+-----------------+
```
