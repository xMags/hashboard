import { defaultMarkdownSerializer, MarkdownSerializer } from 'prosemirror-markdown';
import type { Node as PMNode } from 'prosemirror-model';

/**
 * Document → markdown. This runs on every save, so its output IS
 * `docs.content` — the exact bytes the `.md` rendition serves to agents and
 * the exact bytes the next `parseMarkdown` reads back.
 *
 * The round trip is normalising, not byte-preserving: a document written with
 * `*` bullets comes back with `-`, and inconsistent heading underlines become
 * ATX hashes. That is inherent to editing a document through a model rather
 * than as text, and it is why the editor must not autosave a document it has
 * merely opened — see the dirty tracking in Editor.svelte.
 */
export const markdownSerializer = new MarkdownSerializer(
	{
		...defaultMarkdownSerializer.nodes,

		/**
		 * Bullets, plus the task marker when the item carries one.
		 *
		 * `renderList`'s third argument is called per child index, which is the
		 * only place with access to both the list (for indentation) and the
		 * individual item (for its checked state).
		 */
		bullet_list(state, node) {
			state.renderList(node, '  ', (index) => {
				const bullet = `${(node.attrs.bullet as string) || '-'} `;
				const checked = node.child(index).attrs.checked as boolean | null;
				if (checked === null || checked === undefined) return bullet;
				return `${bullet}[${checked ? 'x' : ' '}] `;
			});
		},

		/** Verbatim, exactly as it came in. See from-markdown.ts. */
		raw_block(state, node) {
			state.write((node.attrs.source as string).replace(/\s+$/, ''));
			state.closeBlock(node);
		}
	},
	{
		...defaultMarkdownSerializer.marks,
		strikethrough: {
			open: '~~',
			close: '~~',
			mixable: true,
			expelEnclosingWhitespace: true
		}
	}
);

/**
 * Editable document → markdown text.
 *
 * Normalised to exactly one trailing newline for a non-empty document: the
 * serializer emits none, and a file that does not end in a newline produces a
 * spurious last-line diff in every tool that reads `docs.content` as text.
 * Applying it here rather than at the call site keeps the round trip
 * idempotent — serialize(parse(x)) has the same fixed point as
 * serialize(parse(serialize(parse(x)))).
 *
 * Leading blank lines are trimmed for the same stability reason: the editor's
 * code-block escapes can leave an empty paragraph at either edge of the
 * document (trailingParagraph plugin below, ArrowUp escape above), and both
 * must serialize to zero bytes — markdown-it skips leading blank lines on the
 * way back in, so keeping them would make the round trip drift.
 */
export function serializeMarkdown(doc: PMNode): string {
	const text = markdownSerializer.serialize(doc).replace(/^\n+/, '').replace(/\n+$/, '');
	return text === '' ? '' : `${text}\n`;
}
