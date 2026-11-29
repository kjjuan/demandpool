import assert from "node:assert/strict";
import test from "node:test";
import { eligibleAtFreeze } from "./hold-eligibility.ts";

const bid = { status: "PENDING", is_real: true, pi_id: "pi_test", max_cents: 500, qty: 2, capture_before: null };
const hold = { status: "requires_capture", captureBefore: 2000, chargeCreated: 999, amountCapturable: 1000 };

test("a real hold confirmed just before closing counts even if its callback is late", () => {
  assert.equal(eligibleAtFreeze(bid, hold, 1000, 1001, false), true);
  assert.equal(eligibleAtFreeze(bid, { ...hold, chargeCreated: 1001 }, 1000, 1001, false), false);
});

test("a pending mock checkout cannot count as an authorised commitment", () => {
  assert.equal(eligibleAtFreeze(bid, { ...hold, chargeCreated: null, amountCapturable: null }, 1000, 1001, true), false);
  assert.equal(eligibleAtFreeze({ ...bid, status: "HELD", capture_before: 2000 },
    { ...hold, chargeCreated: null, amountCapturable: null }, 1000, 1001, true), true);
});

test("expired, underfunded, unconfirmed and cancelled holds cannot count", () => {
  assert.equal(eligibleAtFreeze(bid, { ...hold, captureBefore: 1001 }, 1000, 1001, false), false);
  assert.equal(eligibleAtFreeze(bid, { ...hold, amountCapturable: 999 }, 1000, 1001, false), false);
  assert.equal(eligibleAtFreeze(bid, { ...hold, chargeCreated: null }, 1000, 1001, false), false);
  assert.equal(eligibleAtFreeze(bid, { ...hold, status: "canceled" }, 1000, 1001, false), false);
});
