import { redirect } from '@sveltejs/kit';
import { GUEST_PRINCIPAL_ID } from '../constants';
import { db } from './db';
import type { Actor } from './services/access';
import { getPrincipal } from './services/principals';

/**
 * Assert the actor the hooks gate has already guaranteed.
 *
 * Every page under `(app)` is behind `hooks.server.ts`, which redirects an
 * anonymous browser to sign-in before a load ever runs — so this narrows
 * `Actor | null` to `Actor` rather than handling a case that can occur.
 *
 * The redirect is the fail-safe, not the mechanism. If the gate is ever
 * loosened, a page whose load assumed an actor should bounce to sign-in, not
 * render a signed-in shell around a crash.
 */
export function actorOrRedirect(locals: App.Locals): Actor {
	if (!locals.actor) redirect(303, '/auth/login');
	return locals.actor;
}

/**
 * The viewer, or the Guest principal for an anonymous browser — ONLY for the
 * three shareable resource pages (/boards/:id, /cards/:id, /docs/:id), whose
 * loads run access checks that answer for Guest via visibility modes. Every
 * other page keeps actorOrRedirect. Pages distinguish "signed in" via
 * `locals.actor`, never via this return value.
 */
export function viewerOrGuest(locals: App.Locals): Actor {
	return locals.actor ?? getPrincipal(db, GUEST_PRINCIPAL_ID);
}
