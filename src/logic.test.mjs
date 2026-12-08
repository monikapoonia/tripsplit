// Run with: npm test
// Covers the money logic: splitting, rounding, join/leave rules, balances, settlement.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { split, eligible, balances, settle } from "./logic.js";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const member = (id, joined = "2026-12-08", left = null) => ({
  id,
  joined_at: `${joined}T00:00:00Z`,
  left_at: left ? `${left}T00:00:00Z` : null,
});
const expense = (paid_by, amount, ids) => ({
  paid_by,
  amount,
  shares: split(amount, ids),
});
// Small deterministic random generator so failures are reproducible.
const rng = (seed) => () =>
  (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

describe("split", () => {
  it("always adds up exactly to the total, for every amount and group size", () => {
    for (let total = 1; total <= 500; total++) {
      for (let n = 1; n <= 9; n++) {
        const ids = Array.from({ length: n }, (_, i) => `p${i}`);
        const shares = Object.values(split(total, ids));
        assert.equal(sum(shares), total, `total=${total} n=${n}`);
        assert.ok(
          Math.max(...shares) - Math.min(...shares) <= 1,
          "shares differ by at most 1 paisa",
        );
      }
    }
  });
  it("hands the leftover paise to the first people", () => {
    assert.deepEqual(split(10001, ["a", "b", "c"]), {
      a: 3334,
      b: 3334,
      c: 3333,
    });
  });
  it("gives everything to a single person", () => {
    assert.deepEqual(split(777, ["a"]), { a: 777 });
  });
});

describe("eligible (late joiners and early leavers)", () => {
  it("excludes someone before they joined and includes the join day", () => {
    const neha = member("neha", "2026-12-11");
    assert.equal(eligible(neha, "2026-12-10"), false);
    assert.equal(eligible(neha, "2026-12-11"), true);
  });
  it("includes the leave day and excludes later days", () => {
    const karan = member("karan", "2026-12-08", "2026-12-10");
    assert.equal(eligible(karan, "2026-12-10"), true);
    assert.equal(eligible(karan, "2026-12-11"), false);
  });
  it("treats someone with no leave date as still active", () => {
    assert.equal(eligible(member("a"), "2027-01-01"), true);
  });
});

describe("balances", () => {
  it("does not count the payer’s own share as owed to themselves", () => {
    const b = balances(
      [member("A"), member("B"), member("C")],
      [expense("A", 300, ["A", "B", "C"])],
    );
    assert.deepEqual(b, { A: 200, B: -100, C: -100 });
  });
  it("only affects people in the split", () => {
    const b = balances(
      [member("A"), member("B"), member("D")],
      [expense("A", 200, ["A", "B"])],
    );
    assert.equal(b.D, 0);
  });
  it("always sums to zero", () => {
    const ms = [member("A"), member("B"), member("C")];
    const b = balances(ms, [
      expense("A", 1001, ["A", "B", "C"]),
      expense("B", 999, ["B", "C"]),
    ]);
    assert.equal(sum(Object.values(b)), 0);
  });
});

describe("settle", () => {
  it("reproduces the Rajasthan sample scenario with 3 payments", () => {
    const ms = [
      member("A"),
      member("R"),
      member("K"),
      member("N", "2026-12-11"),
    ];
    const es = [
      expense("A", 900000, ["A", "R", "K"]), // hotel, Neha not on the trip yet
      expense("R", 240000, ["A", "R", "K"]), // dinner, Neha not on the trip yet
      expense("K", 120000, ["A", "R", "K", "N"]), // scooter, all four
    ];
    const b = balances(ms, es);
    assert.deepEqual(b, { A: 490000, R: -170000, K: -290000, N: -30000 });
    assert.deepEqual(settle(b), [
      { from: "K", to: "A", amt: 290000 },
      { from: "R", to: "A", amt: 170000 },
      { from: "N", to: "A", amt: 30000 },
    ]);
  });
  it("cancels circular debts (A→B→C→A) completely", () => {
    const ms = [member("A"), member("B"), member("C")];
    const es = [
      expense("A", 100, ["B"]),
      expense("B", 100, ["C"]),
      expense("C", 100, ["A"]),
    ];
    assert.deepEqual(settle(balances(ms, es)), []);
  });
  it("does not change its input", () => {
    const b = { A: 100, B: -100 };
    settle(b);
    assert.deepEqual(b, { A: 100, B: -100 });
  });
  it("settles everyone with at most n−1 positive payments (200 random trips)", () => {
    const rand = rng(42);
    for (let t = 0; t < 200; t++) {
      const n = 2 + Math.floor(rand() * 6);
      const ms = Array.from({ length: n }, (_, i) => member(`p${i}`));
      const es = Array.from({ length: 1 + Math.floor(rand() * 12) }, () => {
        const who = ms.filter(() => rand() < 0.6).map((m) => m.id);
        const ids = who.length ? who : [ms[0].id];
        return expense(
          ms[Math.floor(rand() * n)].id,
          1 + Math.floor(rand() * 500000),
          ids,
        );
      });
      const net = balances(ms, es);
      assert.equal(sum(Object.values(net)), 0);
      const plan = settle(net);
      assert.ok(
        plan.length <= n - 1,
        `trip ${t}: ${plan.length} payments for ${n} people`,
      );
      const after = { ...net };
      for (const p of plan) {
        assert.ok(p.amt > 0);
        after[p.from] += p.amt;
        after[p.to] -= p.amt;
      }
      assert.ok(
        Object.values(after).every((v) => v === 0),
        `trip ${t}: not fully settled`,
      );
    }
  });
});
