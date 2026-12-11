import { describe, expect, it } from 'vitest';
import { ApiError, describeError } from './api';

describe('describeError', () => {
	it('rewrites a known input message as a sentence, keeping only its number', () => {
		expect(describeError(new ApiError(400, 'password must be at least 8 characters'))).toBe(
			'Use a password of at least 8 characters.'
		);
	});

	it('drops the rest of a message matched by its prefix', () => {
		expect(
			describeError(new ApiError(403, 'registration is invite-only; an invite code is required'))
		).toBe('You need an invite code to create an account.');
	});

	it('never shows an unknown server message', () => {
		const text = describeError(new ApiError(400, 'neighbor card is not in the target column'));
		expect(text).not.toContain('neighbor');
		expect(text).toBe("That didn't work. Check what you entered and try again.");
	});

	it('describes a failure by its status when the message is unknown', () => {
		expect(describeError(new ApiError(403, 'you cannot edit this card'))).toBe(
			"You don't have permission to do that."
		);
		expect(describeError(new ApiError(409, 'version conflict'))).toContain('Someone else');
		expect(describeError(new ApiError(500, 'SqliteError: database is locked'))).toBe(
			'Something went wrong on our side. Try again.'
		);
	});

	it('treats a thrown non-API error as an unreachable server, hiding its text', () => {
		const text = describeError(new TypeError('Failed to fetch'));
		expect(text).not.toContain('fetch');
		expect(text).toMatch(/server|offline/);
	});
});
