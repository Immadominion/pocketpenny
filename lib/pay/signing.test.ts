// Offline. REAL is an approval the network accepted, from the $20 payment a22161f5…a1ed.
import assert from "node:assert/strict";
import { createPublicKey, sign as nodeSign, generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { Address, xdr } from "@stellar/stellar-sdk";
import { net } from "./network.ts";
import { checkFee, draftApproval, ledgerNow, onceOnly, rawSignature, signedMark, type Agreed } from "./signing.ts";
import { letHelp, sendEuros } from "./stellar.ts";

const REAL = "AAAAAgAAAAFmPkNcfoLfFo2rt+WtULDnmOdOhWcq0hISy4JU/dPKGTfDkEJyKahLAGHCCwAAABEAAAABAAAAAgAAAA8AAAAQY29udGV4dF9ydWxlX2lkcwAAABAAAAABAAAAAgAAAAMAAAACAAAAAwAAAAEAAAAPAAAAB3NpZ25lcnMAAAAAEQAAAAEAAAABAAAAEAAAAAEAAAADAAAADwAAAAhFeHRlcm5hbAAAABIAAAAB6D0AcjnOmCjEnjKyQDkA95z28uCz/EVLvIRIKc80DgkAAAANAAAAICwMnAqQ77D0pzuiuYxPdhN949YhMo2/p9N09u6HFIrVAAAADQAAAEAokpDExBkO1Xb4GCG/EVH8/0SddK8qjq8IhUZOTJp1pPAsfhXNtZUHmf2LDg/pu3mIV9UlbborKjpGISLvUOoKAAAAAAAAAAHjDQWoOVZC83D+TNnKd0z3dqws5T7QsnD7wT42uYuwVwAAAANwYXkAAAAABAAAABIAAAABZj5DXH6C3xaNq7flrVCw55jnToVnKtISEsuCVP3TyhkAAAASAAAAAfrj+nYIx7sfqHiiIJdDmNQaYOYSYHcEhX67/n50QMqqAAAACgAAAAAAAAAAAAAAAAvrwgAAAAAKAAAAAAAAAAAAAAAACxYCTgAAAAEAAAAAAAAAAVBFzV7Acpp2j9WtAlBYUt9PAo3Ogw5axSIJukhIOy8BAAAACHRyYW5zZmVyAAAAAwAAABIAAAABZj5DXH6C3xaNq7flrVCw55jnToVnKtISEsuCVP3TyhkAAAASAAAAAeMNBag5VkLzcP5M2cp3TPd2rCzlPtCycPvBPja5i7BXAAAACgAAAAAAAAAAAAAAAAvrwgAAAAAA";
const leo = "CBTD4Q24P2BN6FUNVO36LLKQWDTZRZ2OQVTSVUQSCLFYEVH52PFBTYUW";
const maya = "CD5OH6TWBDD3WH5IPCRCBF2DTDKBUYHGCJQHOBEFP25747TUIDFKVIP5";
const pay = (dollars = 200_000_000n, least = 185_991_758n, to = maya) => sendEuros(leo, to, dollars, least);
const draft = (a: Agreed, id = "p1", until = 100) => draftApproval(a, id, until, net.passphrase);
const digest = (a: Agreed, id?: string, until?: number) => Buffer.from(draft(a, id, until).digest).toString("hex");
const key = { verifier: net.keyVerifier, publicKey: new Uint8Array(32) };

test("we write the same approval the network accepted before", () => {
  const ours = draft(pay()).signedBy(key, new Uint8Array(64));
  const real = xdr.SorobanAuthorizationEntry.fromXdr(REAL, "base64"), { function: called } = real.rootInvocation;
  assert.ok(called.type === "sorobanAuthorizedFunctionTypeContractFn");
  // everybody who runs this puts up a market of their own. All the rest is the same, byte for byte
  const theirs = Address.fromScAddress(called.contractFn.contractAddress), id = (a: Address) => Buffer.from(a.toBuffer()).toString("hex");
  assert.equal(ours.rootInvocation.toXdr("hex").replaceAll(id(new Address(net.desk)), id(theirs)), real.rootInvocation.toXdr("hex"));
  assert.equal(ours.credentials.type, real.credentials.type);
});

test("a signature is good for one amount, one person, one minimum, one payment, one moment", () => {
  const all = [digest(pay()), digest(pay(200_000_001n)), digest(pay(undefined, 1n)), digest(pay(undefined, undefined, leo)), digest(pay(), "p2"), digest(pay(), "p1", 101)];
  assert.equal(new Set(all).size, all.length);
  assert.equal(digest(pay()), digest(pay()), "and signing it again changes nothing");
});

test("the first thing a passkey signs is good for one account, one key of ours and one limit, until one moment", () => {
  const help = (account = leo, k = key, limit = 500_000_000n) => letHelp(account, k, limit), other = { ...key, publicKey: new Uint8Array(32).fill(1) };
  const all = [digest(help()), digest(help(maya)), digest(help(leo, other)), digest(help(leo, key, 500_000_001n)), digest(help(), "p1", 101), digest(pay())];
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(help().rules, [0], "only its owner can say so");
});

test("the lock belongs to the payment", () => {
  assert.equal(onceOnly("a.1.0"), onceOnly("a.1.0"));
  assert.notEqual(onceOnly("a.1.0"), onceOnly("a.1.1"));
});

test("a payment can be found inside whatever transaction carried it, and nobody else's can", () => {
  const signed = Buffer.from(draft(pay()).signedBy(key, new Uint8Array(64)).toXdr());
  assert.ok(signed.includes(signedMark("p1", 100)));
  assert.ok(!signed.includes(signedMark("p2", 100)));
  assert.ok(!signed.includes(signedMark("p1", 101)), "a later try of the same payment is another one");
});

test("a browser's signature becomes the form the network takes", () => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const n = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
  for (let i = 0; i < 40; i++) {
    const data = Buffer.from(`message ${i}`);
    const raw = rawSignature(nodeSign("sha256", data, privateKey));
    assert.equal(raw.length, 64);
    assert.ok(BigInt(`0x${Buffer.from(raw.subarray(32)).toString("hex")}`) <= n / 2n);
    assert.ok(verify("sha256", data, { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" }, raw));
  }
  for (const bad of [Buffer.alloc(0), Buffer.from([0x30, 2, 2, 0]), Buffer.alloc(70)]) assert.throws(() => rawSignature(bad), /not a signature/);
});

test("one server cannot stretch an approval, or name its fee", () => {
  assert.equal(ledgerNow(100, 102), 100);
  assert.throws(() => ledgerNow(9_000_000, 100), /disagree/);
  assert.throws(() => ledgerNow(NaN, 100), /disagree/);
  checkFee("60000");
  assert.throws(() => checkFee("50000001"), /fee/);
});
