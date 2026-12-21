import { canonical } from "../authoring/operations.js";

export async function hash(value) {
  const data =
    value instanceof Uint8Array
      ? value
      : new TextEncoder().encode(canonical(value));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
