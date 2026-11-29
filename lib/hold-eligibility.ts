/** A hold can affect the final price only if it was authorised before closing. */
export function eligibleAtFreeze(
  bid: { status: string; is_real: boolean; pi_id: string | null; max_cents: number; qty: number; capture_before: number | null },
  auth: { status: string; captureBefore: number | null; chargeCreated: number | null; amountCapturable: number | null } | null,
  frozenAt: number,
  checkedAt: number,
  mock: boolean,
) {
  if (!bid.is_real) return bid.status === "HELD";
  if (!bid.pi_id || !["PENDING", "HELD"].includes(bid.status) || !auth || auth.status !== "requires_capture") return false;
  if (!auth.captureBefore || auth.captureBefore <= checkedAt) return false;
  if (mock) return bid.status === "HELD" && Number(bid.capture_before) > checkedAt;
  return auth.chargeCreated !== null && auth.chargeCreated <= frozenAt &&
    auth.amountCapturable !== null && auth.amountCapturable >= bid.max_cents * bid.qty;
}
