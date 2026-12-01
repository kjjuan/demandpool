import assert from "node:assert/strict";
import test from "node:test";
import { partnerAccountForSettlement } from "./settlement-partner.ts";

test("settlement refuses to route funds without a ready connected account", () => {
  assert.throws(() => partnerAccountForSettlement(null, false), /Connect a ready partner before settlement/);
  assert.throws(() => partnerAccountForSettlement({ account_id: "" }, true), /Connect a ready partner before settlement/);
  assert.throws(() => partnerAccountForSettlement({ account_id: "acct_test" }, false), /Finish connected partner onboarding before settlement/);
  assert.equal(partnerAccountForSettlement({ account_id: "acct_test" }, true), "acct_test");
});
