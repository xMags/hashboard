// Scalar API reference, self-hosted: the bundle is vendored into
// static/vendor/scalar.js by scripts/copy-scalar.mjs (npm prepare) — no CDN.
const page = `<!doctype html>
<html>
	<head>
		<title>hashboard API reference</title>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
	</head>
	<body>
		<script id="api-reference" data-url="/api/v1/openapi.json"></script>
		<script src="/vendor/scalar.js"></script>
	</body>
</html>
`;

export const GET = () =>
	new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
