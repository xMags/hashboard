import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addonFailureText, checkAddon, createPkcePair, type SignInAddon } from './addon';

function addon(overrides: Partial<SignInAddon> = {}): SignInAddon {
	return {
		id: 'example',
		name: 'Example',
		label: 'Continue with Example',
		pendingLabel: 'Opening Example…',
		authorizeUrl: () => 'https://sso.example.test/authorize',
		exchange: async () => ({ id: 'u1', displayName: 'U' }),
		...overrides
	};
}

describe('checkAddon', () => {
	it('accepts a lowercase route segment', () => {
		expect(checkAddon(addon({ id: 'my-sso2' })).id).toBe('my-sso2');
	});

	it('refuses ids that are not a clean segment or that built-in routes own', () => {
		for (const id of ['', 'My', 'a/b', '-x', 'x-', 'login', 'logout', 'oidc', 'callback']) {
			expect(() => checkAddon(addon({ id }))).toThrow(/not a usable route segment/);
		}
	});
});

describe('addonFailureText', () => {
	it("prefers the add-on's own wording", () => {
		const own = { title: 'Own', detail: 'words' };
		const a = addon({ failureText: (r) => (r === 'not_allowed' ? own : null) });
		expect(addonFailureText(a, 'not_allowed')).toBe(own);
		expect(addonFailureText(a, 'unavailable').title).toBe("The sign-in service isn't responding");
	});

	it('reads an unknown or forged reason as the generic retry case', () => {
		const a = addon({ failureText: () => ({ title: 'never', detail: '' }) });
		expect(addonFailureText(a, '<script>').title).toBe("Sign-in didn't complete");
		expect(addonFailureText(null, null).title).toBe("Sign-in didn't complete");
	});
});

describe('createPkcePair', () => {
	it('derives the S256 challenge from a 43-character verifier', () => {
		const { verifier, challenge } = createPkcePair();
		expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
	});
});
