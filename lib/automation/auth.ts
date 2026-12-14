import { timingSafeEqual } from "node:crypto";

export function authorizedAutomation(header: string | null, secret: string | undefined) {
  const value = secret?.trim();
  if (!value || !header) return false;
  const expected = Buffer.from(`Bearer ${value}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
