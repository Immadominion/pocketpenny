// What a key agrees to sign. Offline: the approval below is a real one, from
// the $20 payment a22161f5…a1ed, and each test changes one thing about it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { xdr } from "@stellar/stellar-sdk";
import { addr, approvalEnds, checkBeforeSigning, checkFee, dollarsTo, eurcId, i128, tokenCall, usd } from "./lib.ts";

const REAL = "AAAAAgAAAAFmPkNcfoLfFo2rt+WtULDnmOdOhWcq0hISy4JU/dPKGTfDkEJyKahLAGHCCwAAABEAAAABAAAAAgAAAA8AAAAQY29udGV4dF9ydWxlX2lkcwAAABAAAAABAAAAAgAAAAMAAAACAAAAAwAAAAEAAAAPAAAAB3NpZ25lcnMAAAAAEQAAAAEAAAABAAAAEAAAAAEAAAADAAAADwAAAAhFeHRlcm5hbAAAABIAAAAB6D0AcjnOmCjEnjKyQDkA95z28uCz/EVLvIRIKc80DgkAAAANAAAAICwMnAqQ77D0pzuiuYxPdhN949YhMo2/p9N09u6HFIrVAAAADQAAAEAokpDExBkO1Xb4GCG/EVH8/0SddK8qjq8IhUZOTJp1pPAsfhXNtZUHmf2LDg/pu3mIV9UlbborKjpGISLvUOoKAAAAAAAAAAHjDQWoOVZC83D+TNnKd0z3dqws5T7QsnD7wT42uYuwVwAAAANwYXkAAAAABAAAABIAAAABZj5DXH6C3xaNq7flrVCw55jnToVnKtISEsuCVP3TyhkAAAASAAAAAfrj+nYIx7sfqHiiIJdDmNQaYOYSYHcEhX67/n50QMqqAAAACgAAAAAAAAAAAAAAAAvrwgAAAAAKAAAAAAAAAAAAAAAACxYCTgAAAAEAAAAAAAAAAVBFzV7Acpp2j9WtAlBYUt9PAo3Ogw5axSIJukhIOy8BAAAACHRyYW5zZmVyAAAAAwAAABIAAAABZj5DXH6C3xaNq7flrVCw55jnToVnKtISEsuCVP3TyhkAAAASAAAAAeMNBag5VkLzcP5M2cp3TPd2rCzlPtCycPvBPja5i7BXAAAACgAAAAAAAAAAAAAAAAvrwgAAAAAA";
const leo = "CBTD4Q24P2BN6FUNVO36LLKQWDTZRZ2OQVTSVUQSCLFYEVH52PFBTYUW";
const maya = "CD5OH6TWBDD3WH5IPCRCBF2DTDKBUYHGCJQHOBEFP25747TUIDFKVIP5";
const desk = "CDRQ2BNIHFLEF43Q7ZGNTSTXJT3XNLBM4U7NBMTQ7PAT4NVZROYFOSF6";
const least = 185_991_758n;

const entry = () => xdr.SorobanAuthorizationEntry.fromXdr(REAL, "base64");
const pay = (to = maya, dollars = usd(20), min = least) => tokenCall(desk, "pay", addr(leo), addr(to), i128(dollars), i128(min));
const within = [dollarsTo(desk, leo, usd(20))];
/** The same approval with other calls tucked inside it. */
const with_ = (subInvocations: xdr.SorobanAuthorizedInvocation[]) => new xdr.SorobanAuthorizationEntry({
  credentials: entry().credentials,
  rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: entry().rootInvocation.function, subInvocations }),
});
const inner = (op: xdr.Operation) => {
  if (op.body.type !== "invokeHostFunction" || op.body.invokeHostFunctionOp.hostFunction.type !== "hostFunctionTypeInvokeContract") throw new Error("not a call");
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.body.invokeHostFunctionOp.hostFunction.invokeContract), subInvocations: [],
  });
};
const agreed = inner(within[0]);
const other = /something other than/;

test("the payment that was agreed is signed", () => {
  checkBeforeSigning([entry()], leo, pay(), within);
  checkBeforeSigning([with_([agreed])], leo, pay(), within);
});

test("a different person, amount or minimum is not", () => {
  assert.throws(() => checkBeforeSigning([entry()], leo, pay(leo), within), other);
  assert.throws(() => checkBeforeSigning([entry()], leo, pay(maya, usd(2)), within), other);
  assert.throws(() => checkBeforeSigning([entry()], leo, pay(maya, usd(20), least + 1n), within), other);
});

test("a payment slipped in beside or inside the agreed one is not", () => {
  const extra = inner(dollarsTo(maya, leo, usd(1)));
  const nested = new xdr.SorobanAuthorizedInvocation({ function: agreed.function, subInvocations: [extra] });
  assert.throws(() => checkBeforeSigning([with_([agreed, extra])], leo, pay(), within), other);
  assert.throws(() => checkBeforeSigning([with_([nested])], leo, pay(), within), other);
});

test("dollars going elsewhere, more dollars, or another coin is not", () => {
  for (const op of [dollarsTo(maya, leo, usd(20)), dollarsTo(desk, leo, usd(21)), tokenCall(eurcId, "transfer", addr(leo), addr(desk), i128(usd(20)))]) {
    assert.throws(() => checkBeforeSigning([with_([inner(op)])], leo, pay(), within), other);
  }
});

test("an inner call nobody mentioned is not", () => {
  assert.throws(() => checkBeforeSigning([entry()], leo, pay()), other);
});

test("two approvals, none, or another person's is not", () => {
  assert.throws(() => checkBeforeSigning([entry(), entry()], leo, pay(), within), /got 2/);
  assert.throws(() => checkBeforeSigning([], leo, pay(), within), /got 0/);
  assert.throws(() => checkBeforeSigning([entry()], maya, pay(), within), /another account/);
});

test("an approval lasts about a minute, whatever one server claims", () => {
  assert.equal(approvalEnds(1000, 1000), 1012);
  assert.equal(approvalEnds(1001, 1000), 1012);
  assert.equal(approvalEnds(1000, 1001), 1012);
  for (const lie of [1004, 996, 3_000_000, NaN]) assert.throws(() => approvalEnds(lie, 1000), /disagree/);
});

test("a wild network fee is not signed", () => {
  checkFee("41057399");
  assert.throws(() => checkFee("50000001"), /asked to pay a fee of 5.0000001 XLM/);
});
