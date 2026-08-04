import { randomBytes, scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwords';

describe('passwords', () => {
	it('round-trips a password', () => {
		const stored = hashPassword('correct horse battery staple');
		expect(verifyPassword('correct horse battery staple', stored)).toBe(true);
	});

	it('rejects a wrong password', () => {
		const stored = hashPassword('correct horse battery staple');
		expect(verifyPassword('incorrect horse', stored)).toBe(false);
	});

	it('salts: the same password hashes differently every time', () => {
		expect(hashPassword('same input')).not.toBe(hashPassword('same input'));
	});

	it('stores self-describing scrypt parameters', () => {
		expect(hashPassword('x'.repeat(8))).toMatch(/^scrypt\$131072\$8\$1\$[\w-]+\$[\w-]+$/);
	});

	it('verifies hashes minted under different (legacy) parameters', () => {
		// Raising the constants later must not invalidate stored credentials:
		// verification replays the parameters embedded in the hash string.
		const salt = randomBytes(16);
		const key = scryptSync('pw123456', salt, 32, { N: 16384, r: 8, p: 1 });
		const stored = `scrypt$16384$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
		expect(verifyPassword('pw123456', stored)).toBe(true);
	});

	it('rejects a hash whose parameters were tampered with', () => {
		const tampered = hashPassword('pw123456').replace('$131072$', '$16384$');
		expect(verifyPassword('pw123456', tampered)).toBe(false);
	});

	it('rejects malformed stored values without throwing', () => {
		expect(verifyPassword('anything', '')).toBe(false);
		expect(verifyPassword('anything', 'not-a-hash')).toBe(false);
		expect(verifyPassword('anything', 'bcrypt$whatever$x$y')).toBe(false);
		expect(verifyPassword('anything', 'scrypt$abc$8$1$c2FsdA$aGFzaA')).toBe(false);
	});
});
