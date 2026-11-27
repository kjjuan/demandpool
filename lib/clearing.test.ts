// Run with: npm test   (Node's built-in test runner, no extra deps)
import assert from "node:assert/strict";
import { test } from "node:test";
import { clear, demandAt, type Commitment } from "./clearing.ts";

const TIERS = [
  { priceCents: 500, moq: 100 },
  { priceCents: 450, moq: 500 },
  { priceCents: 400, moq: 1000 },
];

const buyers = (...groups: [number, number][]): Commitment[] =>
  groups.flatMap(([cap, n]) => Array.from({ length: n }, () => ({ maxCents: cap, qty: 1 })));

test("demand counts everyone at or above the price", () => {
  const c = buyers([500, 3], [450, 2], [400, 1]);
  assert.equal(demandAt(500, c), 3);
  assert.equal(demandAt(450, c), 5);
  assert.equal(demandAt(400, c), 6);
});

test("qty counts units, not buyers", () => {
  assert.equal(demandAt(400, [{ maxCents: 500, qty: 3 }, { maxCents: 400, qty: 2 }]), 5);
});

test("nothing clears below the first MOQ", () => {
  assert.equal(clear(TIERS, buyers([500, 99])).priceCents, null);
});

test("top tier clears alone", () => {
  assert.equal(clear(TIERS, buyers([500, 100])).priceCents, 500);
});

test("demo seed clears at $4.50 before the last 10", () => {
  const seed = buyers([500, 400], [450, 300], [400, 290]);
  assert.equal(clear(TIERS, [...seed, { maxCents: 500, qty: 1 }]).priceCents, 450);
});

test("demo seed drops to $4.00 after the last 10", () => {
  const all = [...buyers([500, 400], [450, 300], [400, 290]), { maxCents: 500, qty: 1 }, ...buyers([400, 10])];
  const r = clear(TIERS, all);
  assert.equal(r.priceCents, 400);
  assert.deepEqual(r.tiers.map((t) => t.demand), [401, 701, 1001]);
});

test("low bidders do not help higher tiers", () => {
  assert.equal(clear(TIERS, buyers([400, 900], [500, 50])).priceCents, null);
});

test("exact MOQ is enough", () => {
  assert.equal(clear(TIERS, buyers([400, 1000])).priceCents, 400);
});

test("non-integer prices are rejected", () => {
  assert.throws(() => clear([{ priceCents: 4.5, moq: 500 }], []), TypeError);
});
