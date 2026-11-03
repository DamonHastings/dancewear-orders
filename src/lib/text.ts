// Small pure helpers safe to import anywhere (server, client, scripts).

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmail(s: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
}
