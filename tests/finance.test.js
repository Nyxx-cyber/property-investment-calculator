// Unit tests for js/finance.js. Run with: npm test  (uses Node's built-in test runner)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  transferDuty,
  monthlyRepayment,
  balanceAfter,
  analyse,
  sanitise,
  DEFAULTS,
} from '../js/finance.js';

const near = (actual, expected, tolerance, msg) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${msg}: expected ≈${expected}, got ${actual}`);

test('transfer duty: nothing payable up to R1,210,000', () => {
  assert.equal(transferDuty(0), 0);
  assert.equal(transferDuty(450_000), 0);
  assert.equal(transferDuty(1_210_000), 0);
});

test('transfer duty: each SARS bracket', () => {
  assert.equal(transferDuty(1_500_000), 8_700); // 3% of 290,000
  assert.equal(transferDuty(1_663_800), 13_614); // top of bracket 2
  assert.equal(transferDuty(2_000_000), 33_786); // 13,614 + 6% of 336,200
  assert.equal(transferDuty(2_994_800), 106_784); // top of bracket 4
  assert.equal(transferDuty(3_000_000), 107_356); // 106,784 + 11% of 5,200
  assert.equal(transferDuty(15_000_000), 1_461_156); // 1,241,456 + 13% of 1,690,000
});

test('bond repayment matches a published bank figure', () => {
  // R1m over 20 years at 10.25% is widely quoted as about R9,816 a month.
  near(monthlyRepayment(1_000_000, 10.25, 20), 9_816, 1, 'R1m @ 10.25%');
});

test('bond repayment edge cases', () => {
  assert.equal(monthlyRepayment(0, 10, 20), 0);
  assert.equal(monthlyRepayment(240_000, 0, 20), 1_000); // interest-free: straight division
});

test('bond balance starts at the loan and ends at zero', () => {
  near(balanceAfter(405_000, 10.75, 20, 0), 405_000, 0.01, 'start');
  assert.equal(balanceAfter(405_000, 10.75, 20, 240), 0);
  const halfway = balanceAfter(405_000, 10.75, 20, 120);
  assert.ok(halfway > 0 && halfway < 405_000, 'balance falls over time');
});

test('sanitise fills gaps and clamps silly values', () => {
  const s = sanitise({ price: 'abc', depositPct: 150, termYears: 99, vacancyPct: -5 });
  assert.equal(s.price, DEFAULTS.price);
  assert.equal(s.depositPct, 100);
  assert.equal(s.termYears, 30);
  assert.equal(s.vacancyPct, 0);
});

test('analysis: upfront cash is deposit + duty + fees', () => {
  const r = analyse({ price: 1_500_000, depositPct: 10, fees: 50_000 });
  assert.equal(r.upfront.deposit, 150_000);
  assert.equal(r.upfront.transferDuty, 8_700);
  assert.equal(r.upfront.total, 208_700);
  assert.equal(r.upfront.loan, 1_350_000);
});

test('analysis: break-even rent gives zero year-one cash flow', () => {
  const base = analyse(DEFAULTS);
  const atBreakEven = analyse({ ...DEFAULTS, rent: base.metrics.breakEvenRent });
  near(atBreakEven.projection[0].cashFlow, 0, 1, 'cash flow at break-even rent');
});

test('analysis: projection has one row per year and equity grows', () => {
  const r = analyse(DEFAULTS);
  assert.equal(r.projection.length, DEFAULTS.years);
  assert.ok(r.projection.at(-1).equity > r.projection[0].equity);
});

test('analysis: bond payments stop after the term ends', () => {
  const r = analyse({ ...DEFAULTS, termYears: 5, years: 7 });
  assert.ok(r.projection[4].bondPaid > 0);
  assert.equal(r.projection[5].bondPaid, 0);
  assert.equal(r.projection[5].balance, 0);
});
