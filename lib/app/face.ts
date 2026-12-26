/* Face ID in the browser. The passkey stays on the device; only signatures leave it. */

import type { FaceAnswer } from "../pay/send.ts";
import { REAL } from "../mode.ts";
import { SITE_NAME } from "../site.ts";

const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const from = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

/* Which passkey this browser can use by itself. One that was shown with a phone beside it is somewhere else. */
const HERE = "pennywise key";
const isHere = (c: PublicKeyCredential) => { if (c.authenticatorAttachment !== "cross-platform") try { localStorage.setItem(HERE, b64(c.rawId)); } catch { /* then we ask, and the device says it has one */ } };
export const hasKey = (ids: string[]) => { try { return ids.includes(localStorage.getItem(HERE) ?? ""); } catch { return false; } };

export const canUseFace = () => typeof PublicKeyCredential !== "undefined" && !!navigator.credentials?.create;

/** Asks the device to make a passkey, one that can be found again on every device of theirs. `not`: it has one of these already, so it says no. */
export async function makePasskey(called: string, not: string[] = []) {
  // the two kinds open different accounts, and a phone keeps both
  const name = REAL ? called : `${called} (practice)`;
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: SITE_NAME },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }], // P-256, the kind the network can check
      authenticatorSelection: { userVerification: "required", residentKey: "required" },
      excludeCredentials: not.map((id) => ({ type: "public-key" as const, id: from(id) })),
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  const key = (made?.response as AuthenticatorAttestationResponse | undefined)?.getPublicKey();
  if (!made || !key) throw new Error("no passkey");
  isHere(made);
  return { credentialId: b64(made.rawId), publicKey: b64(key) };
}

/** Shows a passkey this person has: one of these, or whichever it is when none is named. */
export async function showPasskey(question: string, ...ids: string[]): Promise<{ credentialId: string; answer: FaceAnswer }> {
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge: from(question), userVerification: "required", timeout: 60_000,
      ...(ids.length ? { allowCredentials: ids.map((id) => ({ type: "public-key" as const, id: from(id) })) } : {}),
    },
  })) as PublicKeyCredential | null;
  if (!got) throw new Error("not signed");
  isHere(got);
  const r = got.response as AuthenticatorAssertionResponse;
  return { credentialId: b64(got.rawId), answer: { authenticatorData: b64(r.authenticatorData), clientDataJSON: b64(r.clientDataJSON), signature: b64(r.signature) } };
}

/** One look per payment. */
export async function signWithFace(credentialId: string, challenges: string[]): Promise<FaceAnswer[]> {
  const answers: FaceAnswer[] = [];
  for (const challenge of challenges) answers.push((await showPasskey(challenge, credentialId)).answer);
  return answers;
}
