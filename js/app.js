/**
 * app.js: wires the form to the maths in finance.js and draws the results.
 *
 * Flow: read inputs → analyse() → render verdict, KPIs, tables and chart.
 * Inputs are mirrored into the URL (?price=…&rent=…) so any scenario can be
 * shared or bookmarked just by copying the address.
 */
import { analyse, DEFAULTS } from './finance.js';

const form = document.getElementById('inputs');
const $ = (id) => document.getElementById(id);

// ---------- Formatting ---------------------------------------------------------
const zar = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR', maximumFractionDigits: 0 });
const money = (n) => zar.format(Math.round(n)).replace(/ /g, ' ').replace('-', '−');
const pct = (n) => `${n.toFixed(1).replace('.', ',')}%`;
/** Short labels for chart axes: R450k, R1,2m. */
const compact = (n) => {
  const abs = Math.abs(n);
  if (abs >= 1e6) return `R${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1).replace('.', ',')}m`;
  if (abs >= 1e3) return `R${Math.round(n / 1e3)}k`;
  return `R${Math.round(n)}`;
};
/** Escape text before it goes into innerHTML (inputs are numbers, but be safe). */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Inputs <-> URL -----------------------------------------------------
function readForm() {
  const values = {};
  for (const el of form.elements) {
    if (el.name) values[el.name] = el.value === '' ? undefined : Number(el.value);
  }
  return values;
}

function fillForm(values) {
  for (const el of form.elements) {
    if (el.name && values[el.name] !== undefined) el.value = values[el.name];
  }
}

function valuesFromUrl() {
  const params = new URLSearchParams(location.search);
  const values = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (params.has(key) && Number.isFinite(Number(params.get(key)))) values[key] = Number(params.get(key));
  }
  return values;
}

function writeUrl(inputs) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(inputs)) {
    if (value !== DEFAULTS[key]) params.set(key, String(value));
  }
  const query = params.toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

// ---------- Rendering ----------------------------------------------------------
function renderVerdict(r) {
  const cf = r.monthly.cashFlow;
  const box = $('verdict');
  const neg = cf < 0;
  box.classList.toggle('is-neg', neg);
  const years = r.inputs.years;
  const end = r.projection.at(-1);
  const firstPositive = r.projection.find((p) => p.cashFlow >= 0);

  let story;
  if (!neg) {
    story = `The rent covers the bond and every cost from month one. After ${years} years you'd have about ${money(end.equity)} in equity.`;
  } else if (firstPositive) {
    story = `You top it up by about ${money(-cf)} a month at first. Rising rent turns it cash-positive in year ${firstPositive.year}, and after ${years} years your equity is about ${money(end.equity)}.`;
  } else {
    story = `You top it up every month for the whole ${years} years. Your equity grows to about ${money(end.equity)}, so you're trading monthly cash for long-term growth.`;
  }
  if (r.metrics.breakEvenRent !== null && neg) {
    story += ` It breaks even at a rent of ${money(r.metrics.breakEvenRent)}.`;
  }

  box.innerHTML = `
    <span class="verdict__label">Monthly cash flow, year one</span>
    <span class="verdict__figure">${neg ? '−' : '+'}${esc(money(Math.abs(cf)))}</span>
    <p class="verdict__text">${esc(story)}</p>`;
}

function setKpi(id, text, negative = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('is-neg', negative);
}

function renderKpis(r) {
  setKpi('k-bond', money(r.monthly.bond));
  setKpi('k-upfront', money(r.upfront.total));
  setKpi('k-gross', pct(r.metrics.grossYieldPct));
  setKpi('k-net', pct(r.metrics.netYieldPct), r.metrics.netYieldPct < 0);
  setKpi('k-coc', pct(r.metrics.cashOnCashPct), r.metrics.cashOnCashPct < 0);
  setKpi('k-break', r.metrics.breakEvenRent === null ? 'n/a' : money(r.metrics.breakEvenRent));
}

/** rows: [label, amount, type] where type is 'in', 'out' or 'total'. */
function ledger(rows) {
  return `<tbody>${rows
    .map(([label, amount, type]) => {
      const neg = type === 'total' && amount < 0;
      const shown = type === 'out' ? `−${money(amount)}` : money(amount);
      return `<tr class="${type}${neg ? ' is-neg' : ''}"><td>${esc(label)}</td><td>${esc(shown)}</td></tr>`;
    })
    .join('')}</tbody>`;
}

function renderTables(r) {
  const m = r.monthly;
  $('monthly').innerHTML = ledger([
    ['Rent', m.rent, 'in'],
    ['Vacancy allowance', m.vacancyLoss, 'out'],
    ['Maintenance', m.maintenance, 'out'],
    ['Letting agent', m.agent, 'out'],
    ['Levies', m.levies, 'out'],
    ['Rates & taxes', m.ratesTaxes, 'out'],
    ['Insurance', m.insurance, 'out'],
    ['Bond repayment', m.bond, 'out'],
    ['Cash flow', m.cashFlow, 'total'],
  ]);

  const u = r.upfront;
  $('upfront').innerHTML = ledger([
    ['Deposit', u.deposit, 'in'],
    ['Transfer duty (SARS)', u.transferDuty, 'in'],
    ['Attorney, bond & deeds fees', u.fees, 'in'],
    ['Cash you need', u.total, 'total'],
    ['Bond amount', u.loan, 'in'],
  ]);

  const head = ['Year', 'Rent collected', 'Costs', 'Bond paid', 'Cash flow', 'Value', 'Bond owing', 'Equity', 'Total return'];
  const body = r.projection
    .map((p) => {
      const cells = [p.collectedRent, p.operatingCosts, p.bondPaid, p.cashFlow, p.value, p.balance, p.equity, p.totalReturn];
      return `<tr><td>${p.year}</td>${cells
        .map((v, idx) => `<td class="${(idx === 3 || idx === 7) && v < 0 ? 'is-neg' : ''}">${esc(money(v))}</td>`)
        .join('')}</tr>`;
    })
    .join('');
  $('projection').innerHTML = `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody>`;
  $('chart-title').textContent = `${r.inputs.years}-year picture`;
}

// ---------- Chart (hand-drawn SVG, no library) ---------------------------------
const SVG_NS = 'http://www.w3.org/2000/svg';
function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

/** Pick a "nice" step (1, 2, 2.5 or 5 × 10^n) so axis labels are round numbers. */
function niceStep(max, ticks = 5) {
  const raw = max / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const norm = raw / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function renderChart(r) {
  const host = $('chart');
  host.innerHTML = '';
  const W = 760, H = 300, pad = { t: 12, r: 16, b: 32, l: 60 };
  const rows = [{ year: 0, value: r.inputs.price, balance: r.upfront.loan, equity: r.inputs.price - r.upfront.loan }, ...r.projection];
  const maxY = Math.max(...rows.map((p) => p.value), 1);
  const step = niceStep(maxY);
  const top = Math.ceil(maxY / step) * step;
  const n = rows.length - 1;
  const x = (i) => pad.l + (i / n) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);

  const end = rows.at(-1);
  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `Over ${n} years the property grows from ${money(r.inputs.price)} to ${money(end.value)}, the bond falls from ${money(r.upfront.loan)} to ${money(end.balance)}, and your equity reaches ${money(end.equity)}. Full figures are in the table below.`,
  });

  // Grid and Y axis labels
  const grid = el('g', { class: 'grid' }, svg);
  const axis = el('g', { class: 'axis' }, svg);
  for (let v = 0; v <= top + 1e-6; v += step) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }, grid);
    el('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, axis).textContent = compact(v);
  }
  // X axis labels (thin them out on long projections)
  const every = n > 15 ? 5 : n > 8 ? 2 : 1;
  rows.forEach((p, i) => {
    if (i % every === 0 || i === n) {
      el('text', { x: x(i), y: H - 10, 'text-anchor': 'middle' }, axis).textContent = i === 0 ? 'Now' : `Yr ${p.year}`;
    }
  });

  // Equity = gap between value and bond, drawn as a shaded band
  const top_ = rows.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  const bottom = rows.map((p, i) => `${x(i)},${y(p.balance)}`).reverse().join(' ');
  el('polygon', { class: 'area--equity', points: `${top_} ${bottom}` }, svg);
  el('polyline', { class: 'line line--value', points: top_ }, svg);
  el('polyline', { class: 'line line--balance', points: rows.map((p, i) => `${x(i)},${y(p.balance)}`).join(' ') }, svg);

  // Hover: a guide line, two dots and a tooltip with that year's figures
  const hoverLine = el('line', { class: 'hover-line', y1: pad.t, y2: H - pad.b, visibility: 'hidden' }, svg);
  const dotV = el('circle', { class: 'dot', r: 5, fill: 'var(--value)', visibility: 'hidden' }, svg);
  const dotB = el('circle', { class: 'dot', r: 5, fill: 'var(--balance)', visibility: 'hidden' }, svg);
  const tip = document.createElement('div');
  tip.className = 'tip';
  host.append(svg, tip);

  const show = (i) => {
    const p = rows[i];
    for (const node of [hoverLine, dotV, dotB]) node.setAttribute('visibility', 'visible');
    hoverLine.setAttribute('x1', x(i));
    hoverLine.setAttribute('x2', x(i));
    dotV.setAttribute('cx', x(i)); dotV.setAttribute('cy', y(p.value));
    dotB.setAttribute('cx', x(i)); dotB.setAttribute('cy', y(p.balance));
    tip.innerHTML = `<strong>${i === 0 ? 'Today' : `Year ${p.year}`}</strong><br>Value ${esc(money(p.value))}<br>Bond ${esc(money(p.balance))}<br>Equity ${esc(money(p.equity))}`;
    const rect = svg.getBoundingClientRect();
    tip.style.left = `${(x(i) / W) * rect.width}px`;
    tip.style.top = `${(y(p.value) / H) * rect.height}px`;
    tip.classList.add('is-on');
  };
  const hide = () => {
    for (const node of [hoverLine, dotV, dotB]) node.setAttribute('visibility', 'hidden');
    tip.classList.remove('is-on');
  };
  svg.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * n);
    show(Math.min(Math.max(i, 0), n));
  });
  svg.addEventListener('pointerleave', hide);
}

// ---------- Update loop -----------------------------------------------------------
function update() {
  const result = analyse(readForm());
  renderVerdict(result);
  renderKpis(result);
  renderTables(result);
  renderChart(result);
  writeUrl(result.inputs);
}

let pending = 0;
form.addEventListener('input', () => {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(update);
});
form.addEventListener('submit', (e) => e.preventDefault());

// ---------- Buttons ------------------------------------------------------------
function toast(message) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = message;
  t.classList.add('is-on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('is-on'), 2200);
}

$('share').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Link copied: anyone who opens it sees this exact scenario');
  } catch {
    prompt('Copy this link:', location.href);
  }
});

$('reset').addEventListener('click', () => {
  fillForm(DEFAULTS);
  update();
  toast('Back to the example deal');
});

const themeBtn = $('theme');
function syncThemeLabel() {
  const dark = document.documentElement.dataset.theme === 'dark';
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  document.querySelector('meta[name="theme-color"]').content = dark ? '#141614' : '#f6f3ec';
}
themeBtn.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('pic-theme', dark ? 'dark' : 'light'); } catch { /* storage blocked: theme just won't persist */ }
  syncThemeLabel();
});

// Redraw the chart on resize so the tooltip lines up.
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(update, 150);
});

// ---------- Start ------------------------------------------------------------------
fillForm(valuesFromUrl());
syncThemeLabel();
update();
