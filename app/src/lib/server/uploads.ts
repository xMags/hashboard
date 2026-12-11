import { isImageContentType } from '../constants';

/**
 * Upload policy: everything about a file that arrives from outside and must
 * not be believed.
 *
 * Separate from `storage.ts` (which only moves bytes) because the concerns are
 * different: this module is the boundary hardening, and it is where a mistake
 * becomes stored XSS rather than a missing file.
 */

const DEFAULT_MAX_MB = 25;

/**
 * Anonymous visitors upload under a much smaller cap than account holders.
 *
 * A `link-write` URL is a capability its owner hands out deliberately, and it
 * already permits anonymous comments and cards, but those cost bytes, and
 * files cost megabytes. This bounds what a leaked link can do to the disk of a
 * self-hosted box; the per-IP limiter on the route bounds the rate.
 */
export const GUEST_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/**
 * The MCP path is tighter still: base64 inflates by a third and the whole
 * payload rides inside one JSON-RPC message, held in memory in full. Agents
 * attach reports, logs and diffs; this is generous for those and refuses to
 * be a file transfer protocol.
 */
export const MCP_MAX_UPLOAD_BYTES = 1024 * 1024;

/** The instance-wide ceiling for an authenticated upload. See storage.ts on why `process.env`. */
export function maxUploadBytes(): number {
	const configured = Number(process.env.MAX_UPLOAD_MB);
	const mb = Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_MAX_MB;
	return Math.floor(mb * 1024 * 1024);
}

/**
 * Extension → content type. The declared `Content-Type` of an upload is never
 * stored or echoed: it is attacker-chosen, and the whole point of this table is
 * that the response only ever names a type WE picked. Anything unlisted is
 * served as an opaque download.
 */
const CONTENT_TYPES: Record<string, string> = {
	// images
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml',
	ico: 'image/x-icon',
	// documents
	pdf: 'application/pdf',
	txt: 'text/plain',
	md: 'text/markdown',
	csv: 'text/csv',
	json: 'application/json',
	xml: 'application/xml',
	yaml: 'application/yaml',
	yml: 'application/yaml',
	log: 'text/plain',
	rtf: 'application/rtf',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	odt: 'application/vnd.oasis.opendocument.text',
	ods: 'application/vnd.oasis.opendocument.spreadsheet',
	// archives
	zip: 'application/zip',
	gz: 'application/gzip',
	tar: 'application/x-tar',
	'7z': 'application/x-7z-compressed',
	// media
	mp4: 'video/mp4',
	webm: 'video/webm',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	ogg: 'audio/ogg'
};

/**
 * Which types may be served inline. The set itself lives in `lib/constants.ts`
 * because the client needs the same answer; see the reasoning there, including
 * why SVG and PDF are excluded despite being viewable.
 */
export function isInlineType(contentType: string): boolean {
	return isImageContentType(contentType);
}

/** Whether the UI should try to render this as a picture. Same set, by design. */
export const isImageType = isImageContentType;

function extensionOf(filename: string): string {
	const dot = filename.lastIndexOf('.');
	if (dot <= 0 || dot === filename.length - 1) return '';
	return filename.slice(dot + 1).toLowerCase();
}

/** The type we are willing to serve this as, decided from the name alone. */
export function resolveContentType(filename: string): string {
	return CONTENT_TYPES[extensionOf(filename)] ?? 'application/octet-stream';
}

const MAX_FILENAME = 200;

/**
 * A filename fit to store and to put in a header.
 *
 * Path traversal is not what this defends against: the stored name never
 * builds a path (`storage.ts` derives that from the id), so `../../etc/passwd`
 * is inert by construction rather than by filtering. What this DOES prevent is
 * header injection: the name is echoed into `Content-Disposition`, where a
 * newline or a bare quote would let the uploader write response headers.
 */
export function sanitizeFilename(raw: string): string {
	const base = raw.split(/[/\\]/).pop() ?? '';
	const cleaned = base
		// eslint-disable-next-line no-control-regex -- the point is to strip these
		.replace(/[\u0000-\u001f\u007f]/g, '')
		.replace(/["\\]/g, '')
		// A leading dot hides the file on unix listings; trailing dots and spaces
		// are unrepresentable on Windows, where these names also get saved.
		.replace(/^\.+/, '')
		.replace(/[. ]+$/, '')
		.trim();
	if (!cleaned) return 'file';
	if (cleaned.length <= MAX_FILENAME) return cleaned;
	// Truncate the STEM, so the extension survives: it is what decides the
	// content type, and a name cut mid-extension would serve as octet-stream.
	const dot = cleaned.lastIndexOf('.');
	if (dot <= 0 || cleaned.length - dot > 12) return cleaned.slice(0, MAX_FILENAME);
	const ext = cleaned.slice(dot);
	return cleaned.slice(0, MAX_FILENAME - ext.length) + ext;
}

/**
 * `Content-Disposition`, with the filename twice: a quoted ASCII fallback for
 * anything old, and RFC 5987's `filename*` for everything else, which is what
 * makes a non-Latin name arrive intact.
 */
export function contentDisposition(filename: string, inline: boolean): string {
	// Anything outside printable ASCII becomes an underscore in the fallback,
	// which also re-removes the quotes and control characters sanitizeFilename
	// already took out, so a name that reached storage before that existed still
	// cannot break out of the quoted string.
	const ascii = filename.replace(/[^\u0020-\u007e]/g, '_').replace(/["\\]/g, '');
	const encoded = encodeURIComponent(filename).replace(
		/['()*]/g,
		(c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
	);
	return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/**
 * An avatar is drawn small in every list, feed and timeline, so it is capped
 * far below attachments. Sized to admit what a sign-in service hands over for
 * its accounts (a profile picture is rarely resized for us).
 */
export const MAX_AVATAR_BYTES = 512 * 1024;

/**
 * The image type of an avatar, read from its leading bytes, or null for
 * anything that is not a PNG, JPEG, WebP or GIF.
 *
 * Sniffed rather than taken from a filename because an avatar has no name to
 * believe: the bytes are all there is. SVG is refused by construction (it can
 * carry script, and avatars are served from this origin) and so is everything
 * else outside the four formats every browser draws.
 */
export function sniffAvatarType(bytes: Uint8Array): string | null {
	const starts = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
	if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
	if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
	// RIFF....WEBP
	if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
	// GIF87a / GIF89a
	if (
		starts([0x47, 0x49, 0x46, 0x38]) &&
		(bytes[4] === 0x37 || bytes[4] === 0x39) &&
		bytes[5] === 0x61
	)
		return 'image/gif';
	return null;
}
