export const CLIENT_ID = /^c[a-z0-9]{24}$/;

export function newClientId(): string {
  const digits = crypto.getRandomValues(new Uint32Array(24));
  return "c" + Array.from(digits, (n) => (n % 36).toString(36)).join("");
}

export function isClientId(id: unknown): id is string {
  return typeof id === "string" && CLIENT_ID.test(id);
}
