/**
 * finance.js: the maths behind the calculator.
 *
 * Every function here is "pure": numbers in, numbers out, no DOM access.
 * That keeps the logic easy to test (see tests/finance.test.js) and lets the
 * same file run in the browser and in Node.
 *
 * All money values are in South African rand (ZAR).
 * Rates are passed as percentages (10.75 means 10.75%).
 */

/**
 * SARS transfer duty table, effective 1 April 2025 and unchanged for the
 * 2026/27 tax year. One table applies to all buyers (people, companies, trusts).
 * Duty = base + rate × (price − from), using the highest bracket the price exceeds.
 */
export const TRANSFER_DUTY_BRACKETS = Object.freeze([
  { from: 0, base: 0, rate: 0 },
  { from: 1_210_000, base: 0, rate: 0.03 },
  { from: 1_663_800, base: 13_614, rate: 0.06 },
  { from: 2_329_300, base: 53_544, rate: 0.08 },
  { from: 2_994_800, base: 106_784, rate: 0.11 },
  { from: 13_310_000, base: 1_241_456, rate: 0.13 },
]);

/** Round to cents so results don't carry floating-point noise. */
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Transfer duty payable to SARS on a purchase price (no duty if VAT applies). */
export function transferDuty(price) {
  if (!(price > 0)) return 0;
  let bracket = TRANSFER_DUTY_BRACKETS[0];
  for (const b of TRANSFER_DUTY_BRACKETS) {
    if (price > b.from) bracket = b;
  }
  return round2(bracket.base + (price - bracket.from) * bracket.rate);
}

/**
 * Monthly bond (mortgage) repayment using the standard amortisation formula:
 *   PMT = P × r / (1 − (1 + r)^−n)
 * where r is the monthly rate and n the number of monthly payments.
 */
export function monthlyRepayment(principal, annualRatePct, years) {
  const n = Math.round(years * 12);
  if (!(principal > 0) || n <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/** Outstanding bond balance after a number of monthly payments. */
export function balanceAfter(principal, annualRatePct, years, monthsPaid) {
  const n = Math.round(years * 12);
  if (!(principal > 0) || n <= 0) return 0;
  const k = Math.min(Math.max(monthsPaid, 0), n);
  if (k === n) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal * (1 - k / n);
  const pmt = monthlyRepayment(principal, annualRatePct, years);
  const growth = Math.pow(1 + r, k);
  return Math.max(principal * growth - (pmt * (growth - 1)) / r, 0);
}

/** Default scenario: a small student-rental unit, the kind of deal the app was built for. */
export const DEFAULTS = Object.freeze({
  price: 450_000, // purchase price
  depositPct: 10, // deposit as % of price
  fees: 30_000, // conveyancing, bond registration and deeds office fees (estimate)
  ratePct: 10.75, // bond interest rate (prime, Nov 2026)
  termYears: 20, // bond term
  rent: 5_500, // monthly rent
  vacancyPct: 8.3, // % of the year the unit stands empty (8.3% ≈ one month)
  levies: 900, // monthly body-corporate levies
  ratesTaxes: 450, // monthly municipal rates and taxes
  insurance: 250, // monthly building/landlord insurance
  maintenancePct: 5, // maintenance budget, % of rent collected
  agentPct: 8, // letting-agent fee, % of rent collected (0 if self-managed)
  rentGrowthPct: 5, // yearly rent escalation
  capitalGrowthPct: 4, // yearly property value growth
  costInflationPct: 5, // yearly growth of levies, rates and insurance
  years: 10, // projection horizon
});

/** Replace missing or invalid inputs with defaults and keep values in sensible ranges. */
export function sanitise(raw = {}) {
  const out = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const v = Number(raw[key]);
    out[key] = Number.isFinite(v) ? v : fallback;
  }
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  out.price = Math.max(out.price, 0);
  out.depositPct = clamp(out.depositPct, 0, 100);
  out.fees = Math.max(out.fees, 0);
  out.ratePct = clamp(out.ratePct, 0, 50);
  out.termYears = clamp(Math.round(out.termYears), 1, 30);
  out.rent = Math.max(out.rent, 0);
  out.vacancyPct = clamp(out.vacancyPct, 0, 100);
  out.levies = Math.max(out.levies, 0);
  out.ratesTaxes = Math.max(out.ratesTaxes, 0);
  out.insurance = Math.max(out.insurance, 0);
  out.maintenancePct = clamp(out.maintenancePct, 0, 100);
  out.agentPct = clamp(out.agentPct, 0, 100 - out.maintenancePct);
  out.rentGrowthPct = clamp(out.rentGrowthPct, -50, 50);
  out.capitalGrowthPct = clamp(out.capitalGrowthPct, -50, 50);
  out.costInflationPct = clamp(out.costInflationPct, -50, 50);
  out.years = clamp(Math.round(out.years), 1, 30);
  return out;
}

/**
 * Run the full analysis for one scenario.
 * Returns the upfront costs, year-one monthly picture, headline ratios and a
 * year-by-year projection.
 */
export function analyse(rawInputs) {
  const i = sanitise(rawInputs);

  // --- Upfront ---------------------------------------------------------------
  const deposit = (i.price * i.depositPct) / 100;
  const loan = i.price - deposit;
  const duty = transferDuty(i.price);
  const cashInvested = deposit + duty + i.fees;
  const bond = monthlyRepayment(loan, i.ratePct, i.termYears);

  // Share of collected rent that is left after maintenance and agent fees.
  const keepShare = 1 - (i.maintenancePct + i.agentPct) / 100;
  const occupied = 1 - i.vacancyPct / 100;

  // --- Year-by-year projection ------------------------------------------------
  const projection = [];
  let cumulativeCashFlow = 0;
  for (let y = 1; y <= i.years; y++) {
    const rentGrowth = Math.pow(1 + i.rentGrowthPct / 100, y - 1);
    const costGrowth = Math.pow(1 + i.costInflationPct / 100, y - 1);

    const grossRent = i.rent * rentGrowth * 12;
    const collectedRent = grossRent * occupied;
    const variableCosts = collectedRent * (1 - keepShare);
    const fixedCosts = (i.levies + i.ratesTaxes + i.insurance) * costGrowth * 12;
    const netOperatingIncome = collectedRent - variableCosts - fixedCosts;

    // Only count bond payments that fall inside the term.
    const monthsThisYear = Math.max(Math.min(12, i.termYears * 12 - (y - 1) * 12), 0);
    const bondPaid = bond * monthsThisYear;

    const cashFlow = netOperatingIncome - bondPaid;
    cumulativeCashFlow += cashFlow;

    const value = i.price * Math.pow(1 + i.capitalGrowthPct / 100, y);
    const balance = balanceAfter(loan, i.ratePct, i.termYears, y * 12);
    const equity = value - balance;

    projection.push({
      year: y,
      grossRent: round2(grossRent),
      collectedRent: round2(collectedRent),
      operatingCosts: round2(variableCosts + fixedCosts),
      netOperatingIncome: round2(netOperatingIncome),
      bondPaid: round2(bondPaid),
      cashFlow: round2(cashFlow),
      cumulativeCashFlow: round2(cumulativeCashFlow),
      value: round2(value),
      balance: round2(balance),
      equity: round2(equity),
      // What you'd walk away with (before selling costs and CGT) versus what you put in.
      totalReturn: round2(equity + cumulativeCashFlow - cashInvested),
    });
  }

  // --- Year-one monthly picture ----------------------------------------------
  const first = projection[0];
  const monthly = {
    rent: round2(i.rent),
    vacancyLoss: round2(i.rent * (i.vacancyPct / 100)),
    maintenance: round2((i.rent * occupied * i.maintenancePct) / 100),
    agent: round2((i.rent * occupied * i.agentPct) / 100),
    levies: round2(i.levies),
    ratesTaxes: round2(i.ratesTaxes),
    insurance: round2(i.insurance),
    bond: round2(bond),
    cashFlow: round2(first.cashFlow / 12),
  };

  // Rent at which year-one cash flow is exactly zero.
  const fixedMonthly = i.levies + i.ratesTaxes + i.insurance + bond;
  const breakEvenRent = occupied * keepShare > 0 ? fixedMonthly / (occupied * keepShare) : Infinity;

  const last = projection[projection.length - 1];
  return {
    inputs: i,
    upfront: {
      deposit: round2(deposit),
      transferDuty: duty,
      fees: round2(i.fees),
      total: round2(cashInvested),
      loan: round2(loan),
    },
    monthly,
    metrics: {
      grossYieldPct: i.price > 0 ? round2(((i.rent * 12) / i.price) * 100) : 0,
      netYieldPct: i.price > 0 ? round2((first.netOperatingIncome / i.price) * 100) : 0,
      cashOnCashPct: cashInvested > 0 ? round2((first.cashFlow / cashInvested) * 100) : 0,
      breakEvenRent: Number.isFinite(breakEvenRent) ? round2(breakEvenRent) : null,
      equityAtEnd: last.equity,
      totalReturnAtEnd: last.totalReturn,
    },
    projection,
  };
}
