/**
 * Cifrado de secretos en reposo (tokens de agente, credenciales). AES-GCM con una
 * clave de 32 bytes en base64 (env `SECRETS_KEY`). Sin clave → no-op (degradación
 * elegante para dev). Formato del cifrado: `enc:v1:<iv_b64>:<ct_b64>`.
 */
const PREFIX = "enc:v1:";
const enc = new TextEncoder();
const dec = new TextDecoder();

function toBuf(u: Uint8Array): ArrayBuffer {
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}
function b64(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function unb64(s: string): ArrayBuffer {
  return toBuf(Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)));
}
async function importKey(keyB64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", unb64(keyB64), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Cifra `plaintext`. Sin clave devuelve el texto tal cual. */
export async function encryptSecret(plaintext: string, keyB64?: string): Promise<string> {
  if (!keyB64 || !plaintext) return plaintext;
  const key = await importKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, toBuf(enc.encode(plaintext)));
  return `${PREFIX}${b64(toBuf(iv))}:${b64(ct)}`;
}

/** Descifra un valor cifrado por `encryptSecret`. Si no está cifrado, lo devuelve
 *  tal cual (compatibilidad con datos antiguos en claro). */
export async function decryptSecret(value: string, keyB64?: string): Promise<string> {
  if (!keyB64 || !value.startsWith(PREFIX)) return value;
  const parts = value.split(":"); // enc : v1 : <iv> : <ct>
  const ivB64 = parts[2];
  const ctB64 = parts[3];
  if (!ivB64 || !ctB64) return value;
  const key = await importKey(keyB64);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(ivB64) }, key, unb64(ctB64));
  return dec.decode(pt);
}
