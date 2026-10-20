import crypto from 'crypto';

/** How long a code stays valid. */
export const CODE_TTL_MINUTES = 10;
/** Minimum wait between "Resend code" requests for the same account. */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Wrong guesses allowed before the code is invalidated. */
export const MAX_CODE_ATTEMPTS = 5;

/** Cryptographically secure 6-digit code, e.g. "042917". */
export function generateVerificationCode(): string {
  return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

export function getCodeExpirationTime(): Date {
  return new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000);
}

/**
 * Only a keyed hash of the code is stored in the database, never the code itself.
 * The key is VERIFICATION_CODE_SECRET (optional) or falls back to the service role key.
 */
export function hashVerificationCode(userId: string, code: string): string {
  const secret =
    process.env.VERIFICATION_CODE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('Missing secret for hashing verification codes');
  }
  return crypto.createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}

/** Constant-time comparison of two hex hashes. */
export function hashesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Demo/testing switch. When "true" AND the email could not be delivered, the code is
 * shown on screen so you can still test with addresses Resend refuses to send to.
 * Keep this OFF (unset) in real production.
 */
export function isManualVerificationAllowed(): boolean {
  return process.env.ALLOW_MANUAL_VERIFICATION === 'true';
}
