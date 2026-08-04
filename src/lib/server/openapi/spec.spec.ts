import { describe, expect, it } from 'vitest';
import { operations, openApiSpec, renderLlmsTxt } from './spec';

// The document is assembled from three hand-wired seams — the operations
// registry, the response-component registry, and buildPaths gluing them — so
// these tests hold the glue: every operation documents its response, and every
// $ref lands on a component that exists.

function collectRefs(node: unknown, refs: string[] = []): string[] {
	if (Array.isArray(node)) {
		for (const item of node) collectRefs(item, refs);
	} else if (node && typeof node === 'object') {
		for (const [key, value] of Object.entries(node)) {
			if (key === '$ref' && typeof value === 'string') refs.push(value);
			else collectRefs(value, refs);
		}
	}
	return refs;
}

describe('openapi spec', () => {
	const paths = openApiSpec.paths as Record<string, Record<string, Record<string, unknown>>>;
	const schemas = openApiSpec.components.schemas as Record<string, unknown>;

	it('serializes cleanly', () => {
		expect(() => JSON.stringify(openApiSpec)).not.toThrow();
	});

	it('registers every operation under its path and method', () => {
		for (const op of operations) {
			expect(paths[op.path], op.path).toBeDefined();
			expect(paths[op.path][op.method], `${op.method} ${op.path}`).toBeDefined();
		}
	});

	it('documents a response body for every operation except the spec itself', () => {
		for (const op of operations) {
			const entry = paths[op.path][op.method] as {
				responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
			};
			const success = Object.entries(entry.responses).find(([status]) => status.startsWith('2'));
			expect(success, `${op.method} ${op.path} has a 2xx response`).toBeDefined();
			const schema = success![1].content?.['application/json']?.schema;
			if (op.response === null) expect(schema).toBeUndefined();
			else expect(schema, `${op.method} ${op.path} has a response schema`).toBeDefined();
		}
	});

	it('resolves every $ref in the document', () => {
		for (const ref of collectRefs(openApiSpec)) {
			const match = ref.match(/^#\/components\/(schemas|responses)\/(.+)$/);
			expect(match, `unexpected ref shape: ${ref}`).not.toBeNull();
			const [, section, name] = match!;
			const target =
				section === 'schemas' ? schemas[name] : openApiSpec.components.responses[name as 'Error'];
			expect(target, `${ref} resolves`).toBeDefined();
		}
	});

	it('emits date-time formats without the validation regex', () => {
		const board = schemas.Board as { properties: Record<string, Record<string, unknown>> };
		expect(board.properties.createdAt.format).toBe('date-time');
		expect(board.properties.createdAt.pattern).toBeUndefined();
	});

	it('renders every operation into llms.txt', () => {
		const txt = renderLlmsTxt();
		for (const op of operations) {
			expect(txt, `${op.method} ${op.path} in llms.txt`).toContain(
				`${op.method.toUpperCase()} ${op.path}`
			);
		}
	});
});
