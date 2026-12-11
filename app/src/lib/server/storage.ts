import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Attachment bytes on disk.
 *
 * Every function here is SYNCHRONOUS, and that is a contract rather than a
 * convenience: services are synchronous so no `await` can interleave inside a
 * transaction (CLAUDE.md), and a service writing files through `fs/promises`
 * would quietly break that guarantee for every caller. The async half of an
 * upload (draining the multipart body) belongs to the route adapter, which
 * hands the service finished bytes.
 */

const DEFAULT_DIR = 'data/attachments';

/**
 * Where the bytes live.
 *
 * `process.env` rather than `$env/dynamic/private`, which the rest of the app
 * uses: this module is pulled in by the service layer, and the service layer
 * runs under vitest with no SvelteKit runtime, where that virtual module is a
 * snapshot frozen at config load. Reading it there silently yielded the default,
 * so the tests wrote into the repository and passed, because both the code
 * and the assertion agreed on the wrong directory. Under adapter-node
 * `$env/dynamic/private` is a view of `process.env` anyway, so production
 * behaviour is unchanged. Read per call so a test can repoint it.
 */
export function attachmentRoot(): string {
	return resolve(process.env.ATTACHMENTS_DIR || DEFAULT_DIR);
}

/**
 * The file backing an attachment id.
 *
 * Sharded on the id's first two hex characters, so one directory never
 * accumulates every attachment in the instance; a flat directory with a
 * hundred thousand entries is slow to stat and unusable to `ls` during an
 * incident. 256 shards is plenty for a self-hosted box.
 *
 * DERIVED from the id, never stored alongside it. A `storage_key` column would
 * be a second source of truth for one fact, and the one free to drift.
 */
function blobPath(id: string): string {
	// Ids are server-generated UUIDs, so this can only fail if a caller passes
	// something that never came from the table. Checked anyway: it is the one
	// place a string becomes a filesystem path, and `..` must never reach it.
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
		throw new Error(`refusing to build a blob path for a non-uuid id: ${id}`);
	}
	return join(attachmentRoot(), id.slice(0, 2), id);
}

export function sha256Of(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Write the bytes for an attachment.
 *
 * Callers write the FILE FIRST and the row second. Crashing between the two
 * then leaves an orphan file (invisible garbage) where the other order would
 * leave a row pointing at nothing, which is a download button that lies.
 * Garbage beats a lie.
 */
export function writeBlob(id: string, bytes: Uint8Array): void {
	const path = blobPath(id);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, bytes);
}

/**
 * The bytes, as a plain `Uint8Array` rather than node's `Buffer` subclass:
 * `Buffer` does not satisfy the DOM `BodyInit` union, so returning one makes
 * every caller that hands it to `new Response()` a type error.
 */
export function readBlob(id: string): Uint8Array<ArrayBuffer> {
	// Copied into a fresh Uint8Array rather than returned as-is: node's `Buffer`
	// is backed by `ArrayBufferLike` (a shared pool slice), and `BodyInit` only
	// accepts a view over a plain `ArrayBuffer`, so a bare readFileSync result
	// cannot be handed to `new Response()`.
	return new Uint8Array(readFileSync(blobPath(id)));
}

/**
 * Delete the bytes. Callers remove the ROW FIRST (inside its transaction) and
 * call this after, for the mirror of the reason above: a failed unlink leaves
 * garbage, never a row whose file is gone.
 *
 * A missing file is success; this runs on paths where the row is already gone
 * and re-deleting must stay harmless.
 */
export function removeBlob(id: string): void {
	rmSync(blobPath(id), { force: true });
}

/**
 * The file holding an agent's picture: `avatars/<principal id>-<sha256>`.
 *
 * Named by the digest as well as the principal so a replacement is a NEW file:
 * written first, the row switched to it second, the old one removed last. A
 * crash anywhere in that sequence leaves either the old picture or an orphan,
 * never a row whose digest describes bytes that are not on disk.
 */
function avatarPath(principalId: string, sha256: string): string {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(principalId)) {
		throw new Error(`refusing to build an avatar path for a non-uuid id: ${principalId}`);
	}
	if (!/^[0-9a-f]{64}$/.test(sha256)) {
		throw new Error(`refusing to build an avatar path for a non-digest: ${sha256}`);
	}
	return join(attachmentRoot(), 'avatars', `${principalId}-${sha256}`);
}

export function writeAvatar(principalId: string, sha256: string, bytes: Uint8Array): void {
	const path = avatarPath(principalId, sha256);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, bytes);
}

/** As `readBlob`: a plain `Uint8Array` so it can be handed to `new Response()`. */
export function readAvatar(principalId: string, sha256: string): Uint8Array<ArrayBuffer> {
	return new Uint8Array(readFileSync(avatarPath(principalId, sha256)));
}

/** A missing file is success, as in `removeBlob`. */
export function removeAvatar(principalId: string, sha256: string): void {
	rmSync(avatarPath(principalId, sha256), { force: true });
}
