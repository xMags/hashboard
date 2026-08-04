import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Password hashing for local accounts. Deliberately NOT in secrets.ts: that
// module's plain SHA-256 is for 256-bit random tokens, where brute force is
// hopeless without salting or stretching. Passwords are low-entropy and get
// scrypt (OWASP parameters). No dependency: node:crypto has it, and sync fits
// the sync service layer.

const SCRYPT_N = 131072; // 2^17
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;
// scrypt needs ~128*N*r bytes; the node default cap (32 MiB) is far below it.
const MAX_MEM = 192 * 1024 * 1024;

/**
 * Hash format: scrypt$N$r$p$<salt>$<key>, salt and key base64url. The
 * parameters travel with the hash so they can be raised later without
 * invalidating existing credentials — verification always replays the
 * stored parameters, never the current constants.
 */
export function hashPassword(password: string): string {
	const salt = randomBytes(16);
	const key = scryptSync(password, salt, KEY_LEN, {
		N: SCRYPT_N,
		r: SCRYPT_R,
		p: SCRYPT_P,
		maxmem: MAX_MEM
	});
	return [
		'scrypt',
		SCRYPT_N,
		SCRYPT_R,
		SCRYPT_P,
		salt.toString('base64url'),
		key.toString('base64url')
	].join('$');
}

/** Constant-time comparison against a stored hash; malformed hashes verify false. */
export function verifyPassword(password: string, stored: string): boolean {
	const parts = stored.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
	const [, nRaw, rRaw, pRaw, saltRaw, keyRaw] = parts;
	const N = Number(nRaw);
	const r = Number(rRaw);
	const p = Number(pRaw);
	if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
	const salt = Buffer.from(saltRaw, 'base64url');
	const expected = Buffer.from(keyRaw, 'base64url');
	if (salt.length === 0 || expected.length === 0) return false;
	let actual: Buffer;
	try {
		actual = scryptSync(password, salt, expected.length, { N, r, p, maxmem: MAX_MEM });
	} catch {
		return false; // parameters out of range
	}
	return timingSafeEqual(actual, expected);
}
