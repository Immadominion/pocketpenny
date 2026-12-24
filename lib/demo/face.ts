/* Face ID in the browser. The passkey stays on the device; only signatures leave it. */

import type { FaceAnswer } from "../pay/send.ts";

const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const from = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export const canUseFace = () => typeof PublicKeyCredential !== "undefined" && !!navigator.credentials?.create;

/** Asks the device to make a passkey. `keep` when it is for good: then it can be found again on every device of theirs. */
export async function makePasskey(name: string, keep = false) {
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Penny" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }], // P-256, the kind the network can check
      authenticatorSelection: { userVerification: "required", residentKey: keep ? "required" : "discouraged" },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  const key = (made?.response as AuthenticatorAttestationResponse | undefined)?.getPublicKey();
  if (!made || !key) throw new Error("no passkey");
  return { credentialId: b64(made.rawId), publicKey: b64(key) };
}

/** Shows a passkey this person has, whichever it is when none is named. */
export async function showPasskey(question: string, credentialId?: string): Promise<{ credentialId: string; answer: FaceAnswer }> {
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge: from(question), userVerification: "required", timeout: 60_000,
      ...(credentialId ? { allowCredentials: [{ type: "public-key" as const, id: from(credentialId) }] } : {}),
    },
  })) as PublicKeyCredential | null;
  if (!got) throw new Error("not signed");
  const r = got.response as AuthenticatorAssertionResponse;
  return { credentialId: b64(got.rawId), answer: { authenticatorData: b64(r.authenticatorData), clientDataJSON: b64(r.clientDataJSON), signature: b64(r.signature) } };
}

/** One look per payment. */
export async function signWithFace(credentialId: string, challenges: string[]): Promise<FaceAnswer[]> {
  const answers: FaceAnswer[] = [];
  for (const challenge of challenges) {
    const got = (await navigator.credentials.get({
      publicKey: {
        challenge: from(challenge),
        allowCredentials: [{ type: "public-key", id: from(credentialId) }],
        userVerification: "required", timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!got) throw new Error("not signed");
    const r = got.response as AuthenticatorAssertionResponse;
    answers.push({ authenticatorData: b64(r.authenticatorData), clientDataJSON: b64(r.clientDataJSON), signature: b64(r.signature) });
  }
  return answers;
}
