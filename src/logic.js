// All money is integer paise. Deterministic: no LLM involved.
export const split = (total, ids) => {
  const n = ids.length,
    b = Math.floor(total / n),
    r = total - b * n;
  return Object.fromEntries(ids.map((id, i) => [id, b + (i < r ? 1 : 0)]));
};
export const eligible = (m, date) =>
  m.joined_at.slice(0, 10) <= date &&
  (!m.left_at || m.left_at.slice(0, 10) >= date);
export const balances = (ms, es) => {
  const b = Object.fromEntries(ms.map((m) => [m.id, 0]));
  for (const e of es) {
    b[e.paid_by] += e.amount;
    for (const [k, v] of Object.entries(e.shares)) b[k] -= v;
  }
  return b;
};
export const settle = (bal) => {
  const d = [],
    c = [],
    out = [];
  for (const [k, v] of Object.entries(bal)) {
    if (v < 0) d.push([k, -v]);
    else if (v > 0) c.push([k, v]);
  }
  while (d.length && c.length) {
    d.sort((x, y) => y[1] - x[1]);
    c.sort((x, y) => y[1] - x[1]);
    const a = Math.min(d[0][1], c[0][1]);
    out.push({ from: d[0][0], to: c[0][0], amt: a });
    d[0][1] -= a;
    c[0][1] -= a;
    if (!d[0][1]) d.shift();
    if (!c[0][1]) c.shift();
  }
  return out;
};
