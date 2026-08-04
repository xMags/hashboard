import { renderMarkdown } from '$lib/markdown/render';
import type { Node as PMNode } from 'prosemirror-model';
import type {
	EditorView,
	NodeView,
	NodeViewConstructor,
	ViewMutationRecord
} from 'prosemirror-view';

/**
 * A list item that is a task.
 *
 * Needs a node view rather than a `toDOM` spec for two reasons: the checkbox
 * has to be clickable (a `toDOM` hole cannot carry an event listener), and it
 * must sit OUTSIDE the editable content — otherwise the caret can be placed
 * inside the box and Backspace deletes the checkbox rather than the text.
 */
class TaskItemView implements NodeView {
	dom: HTMLElement;
	contentDOM: HTMLElement;
	private box: HTMLElement | null = null;
	private body: HTMLElement;
	private checked: boolean | null;

	constructor(
		node: PMNode,
		private view: EditorView,
		private getPos: () => number | undefined
	) {
		this.checked = node.attrs.checked as boolean | null;
		this.dom = document.createElement('li');

		if (this.checked === null) {
			// A plain bullet: no chrome at all, content goes straight in.
			this.contentDOM = this.dom;
			this.body = this.dom;
			return;
		}

		this.dom.className = 'task';
		this.box = document.createElement('span');
		this.box.contentEditable = 'false';
		this.box.addEventListener('mousedown', (event) => {
			// mousedown, not click: click would first move the selection into
			// the item, which visibly jumps the caret before the toggle lands.
			event.preventDefault();
			this.toggle();
		});

		this.body = document.createElement('div');
		this.contentDOM = this.body;

		this.dom.append(this.box, this.body);
		this.paint();
	}

	private paint(): void {
		if (!this.box) return;
		this.box.className = this.checked ? 'box box--on' : 'box';
		this.box.innerHTML = this.checked ? '<svg><use href="#i-check"/></svg>' : '';
		this.box.setAttribute('role', 'checkbox');
		this.box.setAttribute('aria-checked', String(this.checked));
		this.body.className = this.checked ? 'done' : '';
	}

	private toggle(): void {
		const pos = this.getPos();
		if (pos === undefined) return;
		const node = this.view.state.doc.nodeAt(pos);
		if (!node) return;
		this.view.dispatch(
			this.view.state.tr.setNodeMarkup(pos, undefined, {
				...node.attrs,
				checked: !node.attrs.checked
			})
		);
	}

	update(node: PMNode): boolean {
		if (node.type.name !== 'list_item') return false;
		const next = node.attrs.checked as boolean | null;
		// Gaining or losing its checkbox changes the DOM structure, so let
		// ProseMirror rebuild the view rather than mutating it in place.
		if ((next === null) !== (this.checked === null)) return false;
		this.checked = next;
		this.paint();
		return true;
	}

	// The checkbox is ours; the editor should not try to interpret events on it
	// or map DOM mutations inside it back into the document.
	stopEvent(event: Event): boolean {
		return this.box?.contains(event.target as globalThis.Node) ?? false;
	}

	ignoreMutation(mutation: ViewMutationRecord): boolean {
		return this.box?.contains(mutation.target) ?? false;
	}
}

/**
 * A construct the schema does not model, shown rendered but not editable.
 *
 * The node holds its original markdown source and serializes it back verbatim
 * (see from-markdown.ts), so what you see here is a faithful preview of
 * something the editor is deliberately not touching.
 */
class RawBlockView implements NodeView {
	dom: HTMLElement;

	constructor(node: PMNode) {
		this.dom = document.createElement('div');
		this.dom.contentEditable = 'false';
		this.dom.setAttribute('data-raw-block', '');
		this.dom.title = 'Read-only in the editor; saved exactly as written.';
		// Safe: the source came through markdown-it with html:false, so the
		// rendered output contains no author-supplied markup.
		this.dom.innerHTML = renderMarkdown(node.attrs.source as string).html;
	}

	stopEvent(): boolean {
		return true;
	}

	ignoreMutation(): boolean {
		return true;
	}
}

export const nodeViews: Record<string, NodeViewConstructor> = {
	list_item: (node, view, getPos) => new TaskItemView(node, view, getPos),
	raw_block: (node) => new RawBlockView(node)
};
