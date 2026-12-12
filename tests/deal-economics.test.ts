import assert from "node:assert/strict";
import { test } from "node:test";
import { dealEconomics } from "../src/lib/deal-economics.ts";
const base={purchasePrice:100000,conservativeExitValue:120000,worksCost:15000,otherCosts:5000,investorProfitTarget:10000,proposedFee:0};
test("a zero fee cannot hide a shortfall against target",()=>{
 assert.deepEqual(dealEconomics(base),{acquisitionSubtotal:100000,feeHeadroom:0,investorBufferAfterFee:-10000,viableAtProposedFee:false});
 assert.equal(dealEconomics({...base,conservativeExitValue:130000}).viableAtProposedFee,true);
});
test("fees are applied using integer minor units and invalid numbers fail closed",()=>{
 const result=dealEconomics({purchasePrice:100.11,conservativeExitValue:110.22,worksCost:2.01,otherCosts:1.10,investorProfitTarget:5,proposedFee:2});
 assert.equal(result.investorBufferAfterFee,0.0);
 assert.equal(result.viableAtProposedFee,true);
 assert.throws(()=>dealEconomics({...base,purchasePrice:NaN}));
 assert.throws(()=>dealEconomics({...base,proposedFee:-1}));
});
