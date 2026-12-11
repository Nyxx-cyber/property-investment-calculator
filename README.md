# Property Investment Calculator (South Africa)

**Does this property pay?** A buy-to-let calculator built for the South African market. Enter a deal and it works out the bond repayment, SARS transfer duty, the cash you need upfront, your monthly cash flow, yields and a year-by-year projection of value, bond and equity.

**[Live demo →](https://nyxx-cyber.github.io/property-investment-calculator/)**

![Screenshot of the calculator showing a R450,000 student rental](docs/screenshot.png)

## Features

- **SARS transfer duty** using the 2026/27 sliding scale (nil up to R1,210,000, then 3% to 13%)
- **Bond repayment** with the standard amortisation formula, plus the outstanding balance year by year
- **Upfront cash:** deposit + transfer duty + attorney, bond and deeds fees
- **Month-one ledger:** rent, vacancy, maintenance, agent fee, levies, rates, insurance and bond, ending in cash flow
- **Key ratios:** gross yield, net yield, cash-on-cash return and **break-even rent**
- **Plain-English verdict**, for example *"Rising rent turns it cash-positive in year 9"*
- **Interactive chart** (hand-drawn SVG, no chart library) of property value, bond owing and equity, with hover tooltips
- **Shareable scenarios:** every input is mirrored into the URL, so a link reopens the exact deal
- Light and dark themes, responsive down to small phones, keyboard and screen-reader friendly

## How it works

| Figure | Formula |
| --- | --- |
| Bond repayment | `P × r / (1 − (1 + r)^−n)`, where `r` = annual rate ÷ 12 and `n` = months |
| Balance after `k` months | `P(1 + r)^k − PMT × ((1 + r)^k − 1) / r` |
| Net operating income | collected rent − maintenance − agent − levies − rates − insurance |
| Cash flow | net operating income − bond repayments |
| Gross yield | annual rent ÷ price |
| Net yield | year-one net operating income ÷ price |
| Cash-on-cash return | year-one cash flow ÷ cash invested |
| Break-even rent | fixed monthly costs ÷ (occupancy × share of rent kept after % costs) |
| Total return | equity + cumulative cash flow − cash invested |

Rent, fixed costs and property value each grow at their own yearly rate, and bond payments stop once the term ends.

## Tech

- **Vanilla JavaScript (ES modules)**, HTML and CSS: no framework, no build step, no dependencies
- All the maths lives in [`js/finance.js`](js/finance.js) as **pure functions**, kept separate from the UI in [`js/app.js`](js/app.js), so it can be unit-tested in Node
- **Tests** with Node's built-in test runner, covering every transfer-duty bracket, a published bank repayment figure, edge cases and the projection logic
- **GitHub Actions** runs the tests on every push
- Hosted on **GitHub Pages**

## Run it locally

```bash
git clone https://github.com/Nyxx-cyber/property-investment-calculator.git
cd property-investment-calculator

# Any static server works (ES modules need http://, not file://)
npx serve .        # or: python -m http.server

# Run the tests (Node 20+)
npm test
```

## Project structure

```
├── index.html           Page structure and form
├── css/styles.css       Styling, themes and responsive layout
├── js/finance.js        Calculations (pure, tested)
├── js/app.js            UI: reads inputs, renders results and chart
├── tests/               Unit tests (node:test)
└── .github/workflows/   CI
```

## Disclaimer

Estimates only, not financial advice. It ignores income tax on rental profit, capital gains tax and selling costs. Check rates, fees and rentals with your bank, a conveyancer and a local letting agent before you buy.

## Licence

[MIT](LICENSE) © 2026 Roux Duvenhage
