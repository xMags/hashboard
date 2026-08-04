import { createHash, randomBytes } from 'node:crypto';

/** 256-bit URL-safe secret with a greppable prefix ('hb_' tokens, 'hbs_' sessions). */
export function generateSecret(prefix: string): string {
	return prefix + randomBytes(32).toString('base64url');
}

/** Secrets are stored only as SHA-256 hex digests. */
export function hashSecret(raw: string): string {
	return createHash('sha256').update(raw).digest('hex');
}
