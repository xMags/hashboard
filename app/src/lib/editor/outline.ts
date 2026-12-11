import type { OutlineEntry } from '$lib/markdown/render';
import { schema } from '$lib/markdown/schema';
import { createSlugger } from '$lib/markdown/slug';
import { sectionProgress, type ProgressStep } from '$lib/markdown/task-progress';
import type { Node as PMNode } from 'prosemirror-model';

/** An outline entry plus where its heading sits, for the anchor decoration. */
export type HeadingAnchor = OutlineEntry & { pos: number; size: number };

/**
 * The document's outline, read straight off the editor.
 *
 * This is the same list the server computes with `markdownOutline` over the
 * stored markdown, and the page prefers THIS one the moment the editor is up.
 * Not an optimisation; a correctness argument. The server's copy is a snapshot
 * of the last save, so a heading typed a second ago is not in it, and autosave
 * cannot refresh it without re-running the whole page load on every keystroke.
 * More importantly, the outline and the ids the outline links to have to agree,
 * and the way to guarantee that is not to keep two derivations in step but to
 * have one: the rail and `headingAnchors` are the same walk of the same
 * document, so a heading cannot be listed under an id it does not carry.
 *
 * The server's copy still matters: it renders the rail before hydration, and
 * it is what the markdown and JSON renditions serve.
 */
export function documentOutline(doc: PMNode): HeadingAnchor[] {
	const slug = createSlugger();
	const anchors: HeadingAnchor[] = [];
	const steps: ProgressStep[] = [];
	// `descendants`, not `forEach`: markdown allows a heading inside a blockquote
	// or a list item, and the renderer lists those too; missing one here would
	// shift every later duplicate suffix out of step with the stored outline.
	doc.descendants((node, pos) => {
		// A task is a list item with a checkbox; keep descending, since its
		// content can hold nested tasks of its own.
		if (node.type === schema.nodes.list_item && node.attrs.checked !== null) {
			steps.push({ kind: 'task', checked: node.attrs.checked === true });
			return true;
		}
		if (node.type !== schema.nodes.heading) return true;
		steps.push({ kind: 'heading', level: node.attrs.level as number });
		const text = node.textContent;
		anchors.push({
			pos,
			size: node.nodeSize,
			id: slug(text),
			text,
			level: node.attrs.level as number
		});
		return false;
	});
	sectionProgress(steps).forEach((tasks, index) => {
		if (tasks) anchors[index].tasks = tasks;
	});
	return anchors;
}
