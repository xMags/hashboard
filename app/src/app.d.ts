import type { CardPageData } from '$lib/types';
import type { Actor } from '$lib/server/services/access';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** Authenticated principal (human via session, agent via bearer token); null only on open routes. */
			actor: Actor | null;
		}
		interface PageState {
			/**
			 * A card opened from a board.
			 *
			 * The URL becomes /cards/:id via shallow routing and the board stays
			 * mounted behind the overlay; the same URL opened directly is
			 * server-rendered as a full page instead. Holding the payload in
			 * history state is what makes Back close the overlay rather than
			 * navigate away from the board.
			 */
			card?: CardPageData;
		}
		// interface PageData {}
		// interface Platform {}
	}
}

export {};
