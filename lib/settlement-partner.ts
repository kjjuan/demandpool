/** Account id to receive transfers, or a refusal before funds are left unrouted. */
export function partnerAccountForSettlement(
  partner: { account_id?: string | null } | null,
  ready: boolean,
): string {
  if (!partner?.account_id) {
    throw new Error("Connect a ready partner before settlement.");
  }
  if (!ready) {
    throw new Error("Finish connected partner onboarding before settlement.");
  }
  return partner.account_id;
}
