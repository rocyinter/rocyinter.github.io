const MAX_CLOCK_SKEW_SECONDS = 300;
const SIGNATURE_CONTEXT = ".rocy-kyc-nettoyage-v1";

export async function verifyKycCleanupSignature(
  timestamp: string,
  signature: string,
  secret: string,
  nowMilliseconds = Date.now(),
): Promise<boolean> {
  if (!/^\\d{10}$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(nowMilliseconds / 1000 - seconds) > MAX_CLOCK_SKEW_SECONDS) return false;
  if (secret.length < 32) return false;

  const keyBytes = new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(keyBytes).buffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signatureBytes = new Uint8Array(signature.match(/.{2}/g)!.map((part) => parseInt(part, 16)));
  const signedMessage = new TextEncoder().encode(timestamp + SIGNATURE_CONTEXT);
  return await crypto.subtle.verify(
    "HMAC",
    key,
    new Uint8Array(signatureBytes).buffer,
    new Uint8Array(signedMessage).buffer,
  );
}
