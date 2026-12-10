// Vendors Scalar's self-contained browser bundle into static/ so the docs
// page needs no CDN at runtime. Runs from the npm `prepare` hook and before
// every build; the copy is gitignored. The file is not in the package's
// exports map, hence the direct path rather than a vite ?url import.
//
// The docs page is plain HTML outside the Svelte app, so it cannot reach the
// app's bundled fonts either: the Latin subsets of the same two variable
// fonts are copied beside the bundle (static/vendor/fonts/) and declared in
// the page's own CSS. Scalar's default fonts are turned off there, since they
// load from Scalar's servers.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const vendor = join(root, 'static', 'vendor');

mkdirSync(join(vendor, 'fonts'), { recursive: true });

copyFileSync(
	join(modules, '@scalar', 'api-reference', 'dist', 'browser', 'standalone.js'),
	join(vendor, 'scalar.js')
);

const fonts = [
	['inter', 'inter-latin-wght-normal.woff2'],
	['inter', 'inter-latin-ext-wght-normal.woff2'],
	['jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2'],
	['jetbrains-mono', 'jetbrains-mono-latin-ext-wght-normal.woff2']
];
for (const [family, file] of fonts) {
	copyFileSync(
		join(modules, '@fontsource-variable', family, 'files', file),
		join(vendor, 'fonts', file)
	);
}

console.log('copied Scalar and the docs fonts to static/vendor/');
