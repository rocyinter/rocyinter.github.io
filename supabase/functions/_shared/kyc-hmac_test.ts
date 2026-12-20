import { verifyKycCleanupSignature } from "./kyc-hmac.ts";

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function sign(timestamp: string, secret: string): Promise<string> {
  const keyBytes = new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey("raw", new Uint8Array(keyBytes).buffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = new TextEncoder().encode(timestamp + ".rocy-kyc-nettoyage-v1");
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new Uint8Array(message).buffer)));
}

Deno.test("accepte une signature HMAC valide et récente", async () => {
  const secret = "a".repeat(64);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await sign(timestamp, secret);
  if (!await verifyKycCleanupSignature(timestamp, signature, secret)) {
    throw new Error("La signature valide doit être acceptée.");
  }
});

Deno.test("refuse une signature incorrecte", async () => {
  const secret = "b".repeat(64);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  if (await verifyKycCleanupSignature(timestamp, "0".repeat(64), secret)) {
    throw new Error("Une signature incorrecte a été acceptée.");
  }
});

Deno.test("refuse une signature expirée", async () => {
  const secret = "c".repeat(64);
  const timestamp = (Math.floor(Date.now() / 1000) - 600).toString();
  const signature = await sign(timestamp, secret);
  if (await verifyKycCleanupSignature(timestamp, signature, secret)) {
    throw new Error("Une signature trop ancienne a été acceptée.");
  }
});

Deno.test("refuse les secrets trop courts et les horodatages mal formés", async () => {
  if (await verifyKycCleanupSignature("invalid", "0".repeat(64), "short")) {
    throw new Error("Des paramètres mal formés ont été acceptés.");
  }
});
