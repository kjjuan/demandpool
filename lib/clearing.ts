/**
 * DemandPool clearing engine. Pure functions, all money in integer cents.
 *
 * Rule: the clearing price is the lowest tier price p where D(p) >= MOQ(p),
 * and D(p) is the number of units in valid authorisations whose max is at least p.
 * If no tier satisfies that, the campaign does not clear (price = null).
 */
export type Tier = { priceCents: number; moq: number };
export type Commitment = { maxCents: number; qty: number; authorizationValid: boolean };
export type TierResult = Tier & { demand: number; met: boolean };
export type ClearingResult = { priceCents: number | null; moq: number | null; tiers: TierResult[] };

export function demandAt(priceCents: number, commitments: Commitment[]): number {
  let units = 0;
  for (const c of commitments) {
    if (c.authorizationValid && Number.isInteger(c.maxCents) && Number.isInteger(c.qty) &&
        c.maxCents > 0 && c.qty > 0 && c.maxCents >= priceCents) units += c.qty;
  }
  return units;
}

export function clear(tiers: Tier[], commitments: Commitment[], availableUnits = Infinity): ClearingResult {
  for (const t of tiers) {
    if (!Number.isInteger(t.priceCents) || !Number.isInteger(t.moq)) {
      throw new TypeError("tiers must be integer cents and integer units");
    }
    if (t.priceCents <= 0 || t.moq <= 0) throw new RangeError("tier price and MOQ must be positive");
  }
  const results: TierResult[] = [...tiers]
    .sort((a, b) => b.priceCents - a.priceCents) // highest price first
    .map((t) => {
      const demand = demandAt(t.priceCents, commitments);
      return { ...t, demand, met: demand >= t.moq && demand <= availableUnits };
    });
  const met = results.filter((t) => t.met);
  if (met.length === 0) return { priceCents: null, moq: null, tiers: results };
  const best = met.reduce((a, b) => (b.priceCents < a.priceCents ? b : a));
  return { priceCents: best.priceCents, moq: best.moq, tiers: results };
}
