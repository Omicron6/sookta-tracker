import { createHash, timingSafeEqual } from "node:crypto";

/** True when `given` matches EDIT_PASSWORD. Compares fixed-length hashes in constant time. */
export function passwordMatches(given: string): boolean {
  const real = process.env.EDIT_PASSWORD;
  if (!real) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(real).digest();
  return timingSafeEqual(a, b);
}

export const editingConfigured = () => Boolean(process.env.EDIT_PASSWORD && process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);

/** A wrong guess waits a moment, which slows down guessing. */
export const wrongPasswordDelay = () => new Promise((resolve) => setTimeout(resolve, 1000));
