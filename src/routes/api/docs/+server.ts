import { routes } from '$lib/routes';
import type { RequestHandler } from './$types';

// Scalar API reference, self-hosted: the bundle and the fonts are vendored
// into static/vendor/ by scripts/copy-scalar.mjs (npm prepare and build), so
// the page loads nothing from anywhere else.

// Overrides on Scalar's own stylesheet. Scalar's class names and variables are
// its internals, so re-check these after upgrading @scalar/api-reference.
const customCss = `
@font-face {
	font-family: 'Inter Variable';
	font-style: normal;
	font-display: swap;
	font-weight: 100 900;
	src: url(/vendor/fonts/inter-latin-ext-wght-normal.woff2) format('woff2-variations');
	unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;
}
@font-face {
	font-family: 'Inter Variable';
	font-style: normal;
	font-display: swap;
	font-weight: 100 900;
	src: url(/vendor/fonts/inter-latin-wght-normal.woff2) format('woff2-variations');
	unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}
@font-face {
	font-family: 'JetBrains Mono Variable';
	font-style: normal;
	font-display: swap;
	font-weight: 100 800;
	src: url(/vendor/fonts/jetbrains-mono-latin-ext-wght-normal.woff2) format('woff2-variations');
	unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;
}
@font-face {
	font-family: 'JetBrains Mono Variable';
	font-style: normal;
	font-display: swap;
	font-weight: 100 800;
	src: url(/vendor/fonts/jetbrains-mono-latin-wght-normal.woff2) format('woff2-variations');
	unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}

/* hashboard's own palette (the values of src/lib/styles/tokens.css), in
   place of Scalar's default theme. */
:root {
	--scalar-font: 'Inter Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
	--scalar-font-code: 'JetBrains Mono Variable', ui-monospace, 'Cascadia Code', Consolas, monospace;
	--scalar-custom-header-height: 44px;
}
.light-mode {
	--scalar-background-1: #ffffff;
	--scalar-background-2: #f6f6f8;
	--scalar-background-3: #f2f3f5;
	--scalar-color-1: #16181d;
	--scalar-color-2: #4b4f5c;
	--scalar-color-3: #6b6f7b;
	--scalar-color-accent: #3557e0;
	--scalar-background-accent: rgba(53, 87, 224, 0.09);
	--scalar-border-color: rgba(15, 17, 22, 0.09);
}
.dark-mode {
	--scalar-background-1: #0c0d10;
	--scalar-background-2: #15171c;
	--scalar-background-3: #1d2027;
	--scalar-color-1: #ecedf0;
	--scalar-color-2: #a3a7b3;
	--scalar-color-3: #80858f;
	--scalar-color-accent: #8ea2ff;
	--scalar-background-accent: rgba(123, 147, 255, 0.13);
	--scalar-border-color: rgba(255, 255, 255, 0.08);
}

/* Scalar spaces every section 90px top and bottom, which leaves screen-high
   gaps between endpoints. */
.scalar-app .section { padding-top: 40px; padding-bottom: 40px; }
/* The page's own top bar (44px) overlays the start of the content; anchored
   jumps already clear it, so only the introduction needs the extra room. */
.scalar-app .introduction-section { gap: 24px; padding-top: 76px; }
/* A collapsed tag's "Show more" is pulled up 48px into the old 90px gap;
   with the tighter gap that lands it on the operations box. */
.scalar-app .section-container .show-more { top: -12px; margin: 0 auto 28px; }
/* "Show more" inserts the tag's endpoint list in one frame; ease it in
   instead. The list wrapper is display: contents (no box to fade), so its
   endpoint blocks animate. Fill mode backwards, not both: a transform left
   on a block after the animation would re-anchor its sticky children. */
.scalar-app .tag-section-container > .contents > * {
	animation: hb-reveal 0.32s cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
}
@keyframes hb-reveal {
	from { opacity: 0; transform: translateY(-8px); }
}
@media (prefers-reduced-motion: reduce) {
	.scalar-app .tag-section-container > .contents > * { animation: none; }
}

/* Request examples read as a desktop terminal window: the three window
   lights at the start of the title bar. Decorative only. */
.scalar-app .request-card > .scalar-card-header { align-items: center; }
.scalar-app .request-card > .scalar-card-header::before {
	content: '';
	flex: 0 0 auto;
	width: 12px;
	height: 12px;
	margin-right: 52px;
	border-radius: 50%;
	background: #ff5f57;
	box-shadow: 20px 0 0 #febc2e, 40px 0 0 #28c840;
}
`;

// The page's own top bar: the way back into hashboard. Scalar leaves room for
// it through --scalar-custom-header-height above.
const pageCss = `
.hb-top {
	position: fixed;
	inset: 0 0 auto;
	z-index: 1000;
	height: 44px;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 0 16px;
	background: var(--scalar-background-1);
	border-bottom: 1px solid var(--scalar-border-color);
	font: 500 13.5px/1 var(--scalar-font);
	color: var(--scalar-color-3);
}
.hb-top a {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	color: var(--scalar-color-1);
	font-weight: 700;
	text-decoration: none;
	border-radius: 6px;
}
.hb-top a:focus-visible {
	outline: 2px solid var(--scalar-color-accent);
	outline-offset: 3px;
}
.hb-top svg {
	width: 18px;
	height: 18px;
	fill: none;
	stroke-width: 2.6;
	stroke-linecap: round;
}
`;

const mark = `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="hb-mark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#28f4fd"/><stop offset=".35" stop-color="#3d6bfa"/><stop offset=".7" stop-color="#ba53fb"/><stop offset="1" stop-color="#fa3ed6"/></linearGradient></defs><path d="M9 3 7 21M17 3l-2 18M4 8.5h16.5M3.5 15.5H20" stroke="url(#hb-mark)"/></svg>`;

function escapeAttribute(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('"', '&quot;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;');
}

export const GET: RequestHandler = ({ cookies, locals }) => {
	// Follow the theme the visitor picked in the app. Without a saved choice,
	// Scalar follows the system setting.
	const saved = cookies.get('hb_theme');
	const theme = saved === 'light' || saved === 'dark' ? saved : undefined;

	const configuration = {
		url: '/api/v1/openapi.json',
		customCss,
		withDefaultFonts: false,
		hideDarkModeToggle: true,
		...(theme ? { forceDarkModeState: theme } : {}),
		// Scalar's hosted extras ("Ask AI", "Generate MCP", the developer
		// toolbar) call out to Scalar's own services; hashboard documents its
		// API, it does not hand it to a third party.
		showDeveloperTools: 'never',
		agent: { disabled: true },
		mcp: { disabled: true }
	};

	// Signed-in visitors go straight back to their boards; anyone else to the
	// landing page.
	const home = locals.actor ? routes.overview() : routes.landing();

	const page = `<!doctype html>
<html lang="en">
	<head>
		<title>hashboard API reference</title>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<link rel="icon" href="/favicon.svg" />
		<style>${pageCss}</style>
	</head>
	<body>
		<header class="hb-top"><a href="${home}">${mark}hashboard</a><span>·</span><span>API reference</span></header>
		<script id="api-reference" data-configuration="${escapeAttribute(JSON.stringify(configuration))}"></script>
		<script src="/vendor/scalar.js"></script>
	</body>
</html>
`;

	return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};
