export type DealEconomicsInput = {
  purchasePrice: number; conservativeExitValue: number; worksCost: number;
  otherCosts: number; investorProfitTarget: number; proposedFee: number;
};
function pence(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) throw new Error("Invalid deal amount");
  return Math.round((value + Number.EPSILON) * 100);
}
/** A scenario calculation, not an independent valuation or financial approval. */
export function dealEconomics(input: DealEconomicsInput) {
  const purchase=pence(input.purchasePrice), exit=pence(input.conservativeExitValue);
  const costs=pence(input.worksCost)+pence(input.otherCosts);
  const target=pence(input.investorProfitTarget), fee=pence(input.proposedFee);
  const surplus=exit-purchase-costs-target;
  const buffer=surplus-fee;
  return {
    acquisitionSubtotal:(purchase+fee)/100,
    feeHeadroom:Math.max(0,surplus)/100,
    investorBufferAfterFee:buffer/100,
    viableAtProposedFee:buffer>=0,
  };
}
