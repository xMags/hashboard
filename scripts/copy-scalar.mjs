// Vendors Scalar's self-contained browser bundle into static/ so the docs
// page needs no CDN at runtime. Runs from the npm `prepare` hook; the copy is
// gitignored. The file is not in the package's exports map, hence the direct
// path rather than a vite ?url import.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(
	root,
	'node_modules',
	'@scalar',
	'api-reference',
	'dist',
	'browser',
	'standalone.js'
);
const target = join(root, 'static', 'vendor', 'scalar.js');

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log('copied Scalar standalone bundle to static/vendor/scalar.js');
