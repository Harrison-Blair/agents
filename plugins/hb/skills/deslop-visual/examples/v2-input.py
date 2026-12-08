import matplotlib.pyplot as plt

regions = [
    "North America", "Western Europe", "Eastern Europe", "South America", "Middle East",
    "Northern Africa", "Southeast Asia", "East Asia", "Oceania",
]
orders = [240, 190, 80, 90, 60, 40, 120, 140, 40]

fig, ax = plt.subplots()
ax.pie(orders, labels=regions)
ax.set_title("📈 Orders by region")
fig.savefig("v2-pie.png")

fig, ax = plt.subplots()
ax.bar(regions, orders)
ax.set_title("Orders by region")
ax.set_ylabel("Orders")
fig.savefig("v2-bar.png")

years = [2021, 2022, 2023, 2024]
returns = [31, 27, 22, 18]
fig, ax = plt.subplots()
ax.plot(years, returns, marker="o")
ax.set_title("📉 Returned orders per year")
ax.set_ylabel("Returned orders")
fig.savefig("v2-line.png")
