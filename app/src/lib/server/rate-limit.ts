// Fixed-window in-memory rate limiting for the unauthenticated auth endpoints.
// In-memory is correct here, not a shortcut: the app is single-process by
// design (one node, one SQLite file), so there is no other box to coordinate
// with, and losing counters on restart is acceptable for brute-force damping.

type Window = { count: number; resetAt: number };

export class RateLimiter {
	private windows = new Map<string, Window>();

	constructor(
		private readonly max: number,
		private readonly windowMs: number
	) {}

	/** Count an attempt; false means the caller should reject with 429. */
	consume(key: string): boolean {
		const now = Date.now();
		if (this.windows.size > 10_000) this.sweep(now);
		const window = this.windows.get(key);
		if (!window || window.resetAt <= now) {
			this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
			return true;
		}
		window.count += 1;
		return window.count <= this.max;
	}

	/** Clear a key (e.g. after a successful login, so honest retries don't accrue). */
	reset(key: string): void {
		this.windows.delete(key);
	}

	private sweep(now: number): void {
		for (const [key, window] of this.windows) {
			if (window.resetAt <= now) this.windows.delete(key);
		}
	}
}
