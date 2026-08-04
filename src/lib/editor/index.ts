import { parseMarkdown } from '$lib/markdown/from-markdown';
import { schema } from '$lib/markdown/schema';
import { serializeMarkdown } from '$lib/markdown/to-markdown';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { history } from 'prosemirror-history';
import { Slice, type Node as PMNode } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { codeHighlight } from './highlight';
import { markdownInputRules } from './input-rules';
import { editorKeymap } from './keymap';
import { nodeViews } from './node-views';
import { documentOutline, type HeadingAnchor } from './outline';
import {
	caretBlockMarker,
	focusTracking,
	headingAnchors,
	placeholder,
	trailingParagraph
} from './plugins';

export type EditorHandle = {
	view: EditorView;
	/** Current document as markdown — this is what gets saved. */
	getMarkdown: () => string;
	/**
	 * The headings as they stand right now, for the outline rail. The same walk
	 * that stamps the anchor ids, so the rail cannot list an id the document
	 * does not carry — see editor/outline.ts.
	 */
	getOutline: () => HeadingAnchor[];
	/** Replace the document (used after a conflict resolves). */
	setMarkdown: (markdown: string) => void;
	setEditable: (editable: boolean) => void;
	destroy: () => void;
};

/** Where an uploaded file ended up, as the editor needs to reference it. */
export type UploadedFile = { url: string; filename: string; isImage: boolean };

export type EditorOptions = {
	mount: HTMLElement;
	content: string;
	editable: boolean;
	placeholderText?: string;
	/** Called on every transaction that changed the document. */
	onChange: (markdown: string) => void;
	/**
	 * Store a file pasted or dropped into the document, resolving to where it
	 * lives. Omitted where there is nothing to attach to (a read-only surface),
	 * in which case files fall through to the browser's default handling.
	 * Returning null means the upload failed and has already been reported.
	 */
	onUpload?: (file: File) => Promise<UploadedFile | null>;
};

export function createEditor(options: EditorOptions): EditorHandle {
	const buildState = (markdown: string) =>
		EditorState.create({
			doc: padded(parseMarkdown(markdown)),
			plugins: [
				markdownInputRules(),
				...editorKeymap(),
				history(),
				dropCursor({ color: 'var(--accent)', width: 2 }),
				gapCursor(),
				focusTracking(),
				caretBlockMarker(),
				headingAnchors(),
				codeHighlight(),
				trailingParagraph(),
				placeholder(options.placeholderText ?? 'Write something…')
			]
		});

	let editable = options.editable;

	const inCodeBlock = (view: EditorView): boolean =>
		view.state.selection.$head.parent.type === schema.nodes.code_block;

	/**
	 * Put a stored file into the document: images as an embed, everything else
	 * as a link. Returns the position just after it, so a multi-file drop lands
	 * in order rather than stacking in reverse.
	 */
	function insertFile(view: EditorView, file: UploadedFile, at: number | null): number {
		const node = file.isImage
			? schema.nodes.image.create({ src: file.url, alt: file.filename })
			: schema.text(file.filename, [schema.marks.link.create({ href: file.url })]);
		const doc = view.state.doc;
		const raw =
			at === null ? view.state.selection.from : Math.min(Math.max(at, 0), doc.content.size);
		// `near` snaps to the nearest position that can hold inline content. A raw
		// drop coordinate happily lands on a block boundary, where inserting an
		// image node is not a legal step and the whole drop would be lost.
		const pos = TextSelection.near(doc.resolve(raw)).from;
		view.dispatch(view.state.tr.replaceWith(pos, pos, node).scrollIntoView());
		return pos + node.nodeSize;
	}

	/**
	 * Begin uploading pasted or dropped files, inserting each as it lands.
	 *
	 * Returns whether the event was CLAIMED, which it must decide synchronously —
	 * ProseMirror handlers cannot await, so the insertion necessarily happens
	 * later. The consequence: a document edited during the upload may have moved
	 * the drop point, so `insertFile` clamps rather than trusts it. Mapping the
	 * position through the intervening steps needs a placeholder plugin, which is
	 * its own feature.
	 */
	function uploadFiles(view: EditorView, files: FileList, at: number | null): boolean {
		const upload = options.onUpload;
		if (!upload || !files.length) return false;
		const list = Array.from(files);
		void (async () => {
			let pos = at;
			for (const file of list) {
				const stored = await upload(file);
				if (!stored) continue; // failed and already reported
				pos = insertFile(view, stored, pos);
			}
		})();
		return true;
	}

	const view = new EditorView(options.mount, {
		state: buildState(options.content),
		editable: () => editable,
		nodeViews,
		// The editor renders INTO `.prose`, so reading and editing share one
		// typography rule rather than two that have to be kept matching.
		// Spellcheck is off for the whole surface: these documents are made of
		// identifiers, paths and fences, so the checker mostly underlines things
		// that are spelled exactly right. The read-only rendition never shows
		// squiggles anyway — browsers only draw them in editable regions.
		attributes: { class: 'prose', spellcheck: 'false' },

		/**
		 * Markdown wins on paste.
		 *
		 * The plain-text flavour is parsed as markdown and inserted as real
		 * blocks, so pasting a document from a terminal, another editor or an
		 * agent's output yields a document rather than a wall of literal `##`.
		 * text/html is deliberately ignored: two sources of truth for what a
		 * paste means is how a markdown editor ends up with invisible styling
		 * pasted in from a web page.
		 */
		handlePaste(view, event) {
			// Files first: a screenshot on the clipboard has no useful text
			// flavour, and one pasted from a web page carries text/html we ignore
			// anyway. Inside a code block this falls through — an image node cannot
			// live there, and a pasted file is not code.
			const files = event.clipboardData?.files;
			if (files?.length && !inCodeBlock(view) && uploadFiles(view, files, null)) return true;

			const text = event.clipboardData?.getData('text/plain');
			if (!text) return false;
			// Inside a code block, text is text. Parsing there would turn a
			// pasted snippet into headings and lists.
			if (view.state.selection.$head.parent.type === schema.nodes.code_block) return false;

			const parsed = parseMarkdown(text);
			const single = parsed.childCount === 1 && parsed.firstChild?.type.name === 'paragraph';
			const slice = single
				? new Slice(parsed.firstChild!.content, 0, 0)
				: new Slice(parsed.content, 0, 0);
			view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
			return true;
		},

		/**
		 * A file dropped from outside becomes an attachment.
		 *
		 * `moved` is true when the user is dragging content WITHIN the document —
		 * that is a move, and letting it fall through here is what keeps it one.
		 */
		handleDrop(view, event, _slice, moved) {
			if (moved) return false;
			const files = event.dataTransfer?.files;
			if (!files?.length) return false;
			const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
			return uploadFiles(view, files, at?.pos ?? null);
		},

		dispatchTransaction(transaction) {
			const next = view.state.apply(transaction);
			view.updateState(next);
			// Only a real document change is a change. Moving the caret fires
			// transactions too, and treating those as edits would mark a
			// document dirty just for being read.
			if (transaction.docChanged) options.onChange(serializeMarkdown(next.doc));
		}
	});

	return {
		view,
		getMarkdown: () => serializeMarkdown(view.state.doc),
		getOutline: () => documentOutline(view.state.doc),
		setMarkdown: (markdown: string) => view.updateState(buildState(markdown)),
		setEditable: (next: boolean) => {
			editable = next;
			// `editable` is a function prop, so the view has to be told to
			// re-read it; updateState with the same state is the documented way.
			view.updateState(view.state);
		},
		destroy: () => view.destroy()
	};
}

/**
 * The trailingParagraph plugin's invariant, applied at build time —
 * appendTransaction never sees the initial state, so a freshly opened document
 * ending in a code block has to be padded here.
 */
function padded(doc: PMNode): PMNode {
	if (doc.lastChild && doc.lastChild.type !== schema.nodes.paragraph) {
		return doc.copy(doc.content.addToEnd(schema.nodes.paragraph.create()));
	}
	return doc;
}
