import { schema as base } from 'prosemirror-markdown';
import { Schema, type NodeSpec, type MarkSpec } from 'prosemirror-model';

/**
 * The document model the editor edits.
 *
 * Built on prosemirror-markdown's schema — which already covers CommonMark —
 * plus the three things hashboard's dialect adds.
 *
 * TASK LISTS are a `checked` attribute on the ordinary `list_item`, not a
 * second node type. A distinct node would mean every list command
 * (splitListItem, liftListItem, sinkListItem, wrapInList) needs to know about
 * two item types and pick correctly, and every one of those is a place to get
 * it wrong. As an attribute, `checked: null` is a plain bullet and
 * `checked: true | false` is a checkbox, so Enter inside a task list keeps
 * working because it is the same node it always was.
 */
const listItem: NodeSpec = {
	...base.spec.nodes.get('list_item')!,
	attrs: { checked: { default: null as boolean | null } },
	// The editor renders task items through a NodeView (the checkbox has to be
	// clickable and must not be part of the editable text flow). This toDOM is
	// the fallback for any non-editor DOM serialization.
	toDOM(node) {
		const checked = node.attrs.checked as boolean | null;
		if (checked === null) return ['li', 0];
		return ['li', { class: 'task', 'data-checked': String(checked) }, 0];
	}
};

/**
 * The escape hatch, and the reason this editor cannot lose data.
 *
 * The schema models what the editor can meaningfully edit. Anything else in a
 * document — a GFM table today, whatever an agent writes tomorrow — is parsed
 * into this node holding its exact source text, displayed read-only, and
 * serialized back byte-for-byte.
 *
 * Without it, opening a document containing a construct the schema does not
 * model would silently drop it on the next autosave. `docs.content` is what the
 * `.md` rendition serves to agents, so that is data loss, not a display bug.
 */
const rawBlock: NodeSpec = {
	attrs: { source: { default: '' } },
	group: 'block',
	atom: true,
	isolating: true,
	selectable: true,
	defining: true,
	parseDOM: [
		{
			tag: 'div[data-raw-block]',
			getAttrs: (dom) => ({ source: (dom as HTMLElement).getAttribute('data-source') ?? '' })
		}
	],
	toDOM(node) {
		return ['div', { 'data-raw-block': '', 'data-source': node.attrs.source as string }];
	}
};

const strikethrough: MarkSpec = {
	parseDOM: [{ tag: 's' }, { tag: 'del' }, { style: 'text-decoration=line-through' }],
	toDOM() {
		return ['del', 0];
	}
};

export const schema = new Schema({
	nodes: base.spec.nodes.update('list_item', listItem).addToEnd('raw_block', rawBlock),
	marks: base.spec.marks.addToEnd('strikethrough', strikethrough)
});

export const nodes = schema.nodes;
export const marks = schema.marks;
