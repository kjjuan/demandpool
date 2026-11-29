// Run with: npm test   (Node's built-in test runner, no extra deps)
import assert from "node:assert/strict";
import { test } from "node:test";
import { clear, demandAt, type Commitment } from "./clearing.ts";

const TIERS = [
  { priceCents: 1800, moq: 25 },
  { priceCents: 1500, moq: 50 },
  { priceCents: 1200, moq: 100 },
];

const buyers = (...groups: [number, number][]): Commitment[] =>
  groups.flatMap(([cap, n]) => Array.from({ length: n }, () => ({ maxCents: cap, qty: 1, authorizationValid: true })));

test("demand counts everyone at or above the price", () => {
  const c = buyers([1800, 3], [1500, 2], [1200, 1]);
  assert.equal(demandAt(1800, c), 3);
  assert.equal(demandAt(1500, c), 5);
  assert.equal(demandAt(1200, c), 6);
});

test("qty counts units, not buyers", () => {
  assert.equal(demandAt(1200, [{ maxCents: 1800, qty: 3, authorizationValid: true }, { maxCents: 1200, qty: 2, authorizationValid: true }]), 5);
});

test("nothing clears below the first MOQ", () => {
  assert.equal(clear(TIERS, buyers([1800, 24])).priceCents, null);
});

test("top tier clears alone", () => {
  assert.equal(clear(TIERS, buyers([1800, 25])).priceCents, 1800);
});

test("demo seed clears at $18 with 38 buyers", () => {
  const seed = buyers([1800, 25], [1500, 13]);
  assert.equal(clear(TIERS, seed).priceCents, 1800);
});

test("12 more buyers at $15 unlock the next tier", () => {
  const all = [...buyers([1800, 25], [1500, 13]), ...buyers([1500, 12])];
  const r = clear(TIERS, all);
  assert.equal(r.priceCents, 1500);
  assert.deepEqual(r.tiers.map((t) => t.demand), [25, 50, 50]);
});

test("low bidders do not help higher tiers", () => {
  assert.equal(clear(TIERS, buyers([1200, 20], [1800, 4])).priceCents, null);
});

test("exact MOQ is enough", () => {
  assert.equal(clear(TIERS, buyers([1200, 100])).priceCents, 1200);
});

test("non-integer prices are rejected", () => {
  assert.throws(() => clear([{ priceCents: 4.5, moq: 500 }], []), TypeError);
});

test("the 998-unit rehearsal needs both live commitments to unlock S$4", () => {
  const tiers = [{ priceCents: 500, moq: 100 }, { priceCents: 400, moq: 1000 }];
  const background = [{ maxCents: 500, qty: 100, authorizationValid: true }, { maxCents: 400, qty: 898, authorizationValid: true }];
  assert.equal(clear(tiers, background).priceCents, 500);
  assert.equal(clear(tiers, [...background, { maxCents: 500, qty: 1, authorizationValid: true }]).priceCents, 500);
  const result = clear(tiers, [...background, { maxCents: 500, qty: 1, authorizationValid: true }, { maxCents: 400, qty: 1, authorizationValid: true }]);
  assert.equal(result.priceCents, 400);
  assert.equal(result.tiers[0].demand, 101);
  assert.equal(result.tiers[1].demand, 1000);
});

test("supplier stock can disqualify a tier even when demand meets MOQ", () => {
  const tiers = [{ priceCents: 500, moq: 100 }, { priceCents: 400, moq: 200 }];
  const bids = [{ maxCents: 500, qty: 100, authorizationValid: true }, { maxCents: 400, qty: 120, authorizationValid: true }];
  assert.equal(clear(tiers, bids, 210).priceCents, 500);
  assert.equal(clear(tiers, bids, 90).priceCents, null);
});

test("passive, expired, malformed and zero-unit commitments cannot satisfy an MOQ", () => {
  const tier = [{ priceCents: 500, moq: 100 }];
  const bids: Commitment[] = [
    { maxCents: 500, qty: 99, authorizationValid: true },
    { maxCents: 500, qty: 1, authorizationValid: false }, // passive or expired
    { maxCents: 500, qty: 0, authorizationValid: true },
    { maxCents: 500, qty: -1, authorizationValid: true },
    { maxCents: 500.5, qty: 1, authorizationValid: true },
  ];
  assert.equal(clear(tier, bids).priceCents, null);
  assert.equal(clear(tier, [...bids, { maxCents: 500, qty: 1, authorizationValid: true }]).priceCents, 500);
});
