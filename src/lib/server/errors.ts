// Service-layer errors. Routes map them onto HTTP statuses:
// NotFound → 404 (also used to hide the existence of private objects),
// Forbidden → 403, Conflict → 409, Validation → 400, RateLimit → 429.
export class ServiceError extends Error {}

export class NotFoundError extends ServiceError {
	constructor(what: string) {
		super(`${what} not found`);
	}
}

export class ForbiddenError extends ServiceError {}

export class ConflictError extends ServiceError {
	constructor(
		message: string,
		readonly currentVersion?: number
	) {
		super(message);
	}
}

export class ValidationError extends ServiceError {}

/**
 * Too many attempts. Distinct from Forbidden because the caller is not denied
 * — it is denied *now* — and because throwing it lets any surface share one
 * mapping instead of each handler assembling its own 429 response.
 */
export class RateLimitError extends ServiceError {}
