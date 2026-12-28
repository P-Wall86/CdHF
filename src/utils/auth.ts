export const INTERNAL_AUTH_DOMAIN = "cdhf.local";

/**
 * Normalizes a login identifier for Supabase Auth.
 * Plain usernames get the internal domain appended; full email addresses
 * are preserved so existing email-based accounts keep working.
 */
export function toAuthEmail(identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  if (normalized.includes("@")) {
    return normalized;
  }
  return `${normalized}@${INTERNAL_AUTH_DOMAIN}`;
}

/**
 * Returns the friendly username for display in the UI, stripping the
 * internal auth domain while leaving real email addresses intact.
 */
export function displayUsername(email: string | null): string {
  if (!email) return "";
  const suffix = `@${INTERNAL_AUTH_DOMAIN}`;
  if (email.toLowerCase().endsWith(suffix)) {
    return email.slice(0, email.length - suffix.length);
  }
  return email;
}

/**
 * Valid username format: letters, numbers, dots, underscores and hyphens
 * (no spaces), or a valid email address if "@" is present.
 */
export function isValidUsernameInput(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  if (value.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }
  return /^[A-Za-z0-9._-]+$/.test(value);
}
