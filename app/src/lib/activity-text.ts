import { routes } from '$lib/routes';
import type { ResolvedPathname } from '$app/types';
import type { FeedItemView, Visibility } from '$lib/types';

/**
 * Where the feed is being shown. In a card's own feed the card is implicit,
 * "moved this card to Review" rather than repeating its title on every row,
 * so the same event reads differently depending on context.
 */
export type FeedContext = 'global' | 'board' | 'card' | 'doc';

export type ActivityPhrase = {
	/** Words between the actor's name and the subject. */
	lead: string;
	/** The subject, when it should be named. Null when implicit or deleted. */
	subject: { label: string; href: ResolvedPathname | null } | null;
	/** Words after the subject. */
	tail: string | null;
};

type ActivityData = {
	principalId?: string;
	labelId?: string;
	columnId?: string;
	docId?: string;
	name?: string;
	icon?: string | null;
	color?: string | null;
	title?: string;
	filename?: string;
	version?: number;
	visibility?: Visibility;
	to?: { columnId?: string } | null;
	from?: { boardId?: string | null; columnId?: string | null } | null;
};

/**
 * One sentence per mode, composed as lead + tail around the subject:
 * "made this card private" / "shared *Roadmap* by link (view)".
 */
const VISIBILITY_PHRASE: Record<Visibility, { lead: string; tail: string | null }> = {
	private: { lead: 'made', tail: 'private' },
	public: { lead: 'made', tail: 'public' },
	'link-read': { lead: 'shared', tail: 'by link (view)' },
	'link-write': { lead: 'shared', tail: 'by link (edit)' }
};

const HREF: Record<'board' | 'card' | 'doc', (id: string) => ResolvedPathname> = {
	board: routes.board,
	card: routes.card,
	doc: routes.doc
};

/**
 * Turn one activity row into the sentence the design writes.
 *
 * Every branch degrades rather than failing: an id whose row is gone drops out
 * of the phrase instead of printing a UUID, and an unrecognised event type
 * falls back to its own name. The activity log is append-only and outlives the
 * objects it describes, so "the referenced thing no longer exists" is a normal
 * state here, not an error.
 */
export function describeActivity(
	item: FeedItemView,
	context: FeedContext = 'global'
): ActivityPhrase {
	const { names } = item;
	const data = (item.data ?? {}) as ActivityData;
	const nameOf = (id: string | undefined | null): string | null =>
		id ? (names[id] ?? null) : null;

	// The subject is implicit when the feed is already scoped to it.
	const implicit =
		(context === 'card' && item.subject?.type === 'card') ||
		(context === 'doc' && item.subject?.type === 'doc') ||
		(context === 'board' && item.subject?.type === 'board');

	const subject =
		implicit || !item.subject
			? null
			: { label: item.subject.title, href: HREF[item.subject.type](item.subject.id) };

	/** "this card" / "this board": the noun that replaces an implicit subject. */
	const self =
		context === 'card' ? 'this card' : context === 'doc' ? 'this document' : 'this board';

	const phrase = (lead: string, tail: string | null = null): ActivityPhrase => ({
		lead: implicit ? `${lead} ${self}` : lead,
		subject,
		tail
	});

	switch (item.type) {
		case 'board.created':
			return phrase('created');
		case 'board.updated': {
			if (data.visibility) {
				const v = VISIBILITY_PHRASE[data.visibility];
				return phrase(v.lead, v.tail);
			}
			if (data.name !== undefined) return phrase('renamed');
			if (data.icon !== undefined || data.color !== undefined) {
				return phrase('changed the icon of');
			}
			return phrase('updated');
		}
		case 'board.archived':
			return phrase('archived');
		case 'board.unarchived':
			return phrase('restored');

		case 'column.created':
			return { lead: 'added the column', subject: null, tail: nameOf(data.columnId) };
		case 'column.renamed':
			return { lead: 'renamed a column to', subject: null, tail: nameOf(data.columnId) };
		case 'column.moved':
			return { lead: 'reordered the column', subject: null, tail: nameOf(data.columnId) };
		case 'column.archived':
			return { lead: 'archived the column', subject: null, tail: nameOf(data.columnId) };
		case 'column.unarchived':
			return { lead: 'restored the column', subject: null, tail: nameOf(data.columnId) };

		case 'card.created':
			return phrase('created');
		case 'card.updated': {
			if (data.visibility) {
				const v = VISIBILITY_PHRASE[data.visibility];
				return phrase(v.lead, v.tail);
			}
			if (data.title !== undefined) return phrase('renamed');
			return phrase('updated');
		}
		case 'card.moved': {
			// A move with no destination column is a detach: the card came off
			// the board entirely and is now loose.
			const to = nameOf(data.to?.columnId);
			if (!data.to) return phrase('took', 'off the board');
			return phrase('moved', to ? `to ${to}` : null);
		}
		case 'card.archived':
			return phrase('archived');
		case 'card.unarchived':
			return phrase('restored');
		case 'card.assigned': {
			const who = nameOf(data.principalId);
			return implicit
				? { lead: 'assigned', subject: null, tail: who ?? 'someone' }
				: { lead: 'assigned', subject, tail: who ? `to ${who}` : null };
		}
		case 'card.unassigned': {
			const who = nameOf(data.principalId);
			return implicit
				? { lead: 'unassigned', subject: null, tail: who ?? 'someone' }
				: { lead: 'unassigned', subject, tail: who ? `from ${who}` : null };
		}
		case 'card.doc_linked': {
			// One event, two feeds: the subject is the card, the doc rides in
			// data.docId, phrased from whichever side is looking.
			const docName = nameOf(data.docId);
			if (implicit) return { lead: 'linked the document', subject: null, tail: docName };
			if (context === 'doc') return { lead: 'linked', subject, tail: 'to this document' };
			return { lead: `linked ${docName ?? 'a document'} to`, subject, tail: null };
		}
		case 'card.doc_unlinked': {
			const docName = nameOf(data.docId);
			if (implicit) return { lead: 'unlinked the document', subject: null, tail: docName };
			if (context === 'doc') return { lead: 'unlinked', subject, tail: 'from this document' };
			return { lead: `unlinked ${docName ?? 'a document'} from`, subject, tail: null };
		}
		case 'card.labeled': {
			const label = nameOf(data.labelId);
			return implicit
				? { lead: 'added the label', subject: null, tail: label }
				: { lead: 'labelled', subject, tail: label };
		}
		case 'card.unlabeled': {
			const label = nameOf(data.labelId);
			return implicit
				? { lead: 'removed the label', subject: null, tail: label }
				: { lead: 'unlabelled', subject, tail: label };
		}

		case 'doc.created':
			return phrase('created');
		case 'doc.edited': {
			// The version is the point of this event (it is what an agent
			// round-trips as baseVersion), so it is always shown.
			const version = data.version === undefined ? null : `· v${data.version}`;
			if (context === 'card')
				return { lead: 'edited the description', subject: null, tail: version };
			return { ...phrase('edited'), tail: version };
		}
		case 'doc.visibility_changed': {
			const v = data.visibility ? VISIBILITY_PHRASE[data.visibility] : null;
			return v ? phrase(v.lead, v.tail) : phrase('changed the sharing of');
		}
		case 'doc.deleted':
			return { lead: 'deleted the document', subject: null, tail: data.title ?? null };

		case 'comment.added':
			return implicit ? { lead: 'commented', subject: null, tail: null } : phrase('commented on');

		// The filename is carried in `data` rather than looked up: the row it
		// names may already be gone, and the log has to keep reading sensibly
		// after the file is removed.
		case 'attachment.added':
			return implicit
				? { lead: 'attached', subject: null, tail: data.filename ?? 'a file' }
				: { lead: `attached ${data.filename ?? 'a file'} to`, subject, tail: null };
		case 'attachment.removed':
			return implicit
				? { lead: 'removed the attachment', subject: null, tail: data.filename ?? null }
				: { lead: `removed ${data.filename ?? 'a file'} from`, subject, tail: null };

		// No subject: an agent is a principal, not one of the three linkable
		// objects, so its id travels in `data` and its name comes from `names`.
		case 'agent.disabled':
			return { lead: 'deactivated the agent', subject: null, tail: nameOf(data.principalId) };
		case 'agent.enabled':
			return { lead: 'reactivated the agent', subject: null, tail: nameOf(data.principalId) };

		default:
			return { lead: item.type, subject, tail: null };
	}
}

/** A feed row: one event, or a run of like events by one person shown as one. */
export type FeedRow =
	| { kind: 'one'; item: FeedItemView }
	| { kind: 'group'; items: FeedItemView[]; phrase: GroupPhrase };

/**
 * A group's sentence: `lead`, then `count` (the toggle that lists the events),
 * then the optional subject with its preposition, then `tail`.
 * "linked [14 cards] to this document", "made [5 edits] to *Spec* · v8 to v12".
 */
export type GroupPhrase = {
	lead: string;
	count: string;
	subject: { prefix: string; label: string; href: ResolvedPathname | null } | null;
	tail: string | null;
};

/** Neighbouring events further apart than this stay separate rows. */
const GROUP_GAP_MS = 15 * 60 * 1000;
/** Two rows read fine as two rows; three of the same is where a list starts. */
const GROUP_MIN = 3;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What makes two events "the same kind" for grouping, or null when this kind
 * never groups. Everything a group's sentence states once has to be in the
 * key, so the sentence is true of every event in it: the actor, the type, and
 * whatever the phrase names (the document being linked, the destination
 * column, the subject edited).
 */
function groupKey(item: FeedItemView, context: FeedContext): string | null {
	const data = (item.data ?? {}) as ActivityData;
	const base = `${item.actorId}|${item.type}`;
	switch (item.type) {
		case 'card.created':
		case 'card.archived':
		case 'card.unarchived':
		case 'card.labeled':
		case 'card.unlabeled':
			return context === 'card' ? null : base;
		case 'card.moved':
			return context === 'card' ? null : `${base}|${data.to?.columnId ?? 'off'}`;
		case 'card.doc_linked':
		case 'card.doc_unlinked':
			// A card's own feed lists documents; any other feed lists cards
			// linked to one document, which the sentence names.
			return context === 'card' ? base : `${base}|${data.docId ?? ''}`;
		case 'attachment.added':
		case 'doc.edited':
			return item.subject ? `${base}|${item.subject.type}:${item.subject.id}` : null;
		default:
			return null;
	}
}

function groupPhrase(items: FeedItemView[], context: FeedContext): GroupPhrase {
	const first = items[0];
	const n = items.length;
	const data = (first.data ?? {}) as ActivityData;
	const nameOf = (id: string | undefined | null) => (id ? (first.names[id] ?? null) : null);
	const subjectOf = (prefix: string): GroupPhrase['subject'] => {
		const implicit =
			(context === 'card' && first.subject?.type === 'card') ||
			(context === 'doc' && first.subject?.type === 'doc') ||
			(context === 'board' && first.subject?.type === 'board');
		if (implicit || !first.subject) return null;
		return {
			prefix,
			label: first.subject.title,
			href: HREF[first.subject.type](first.subject.id)
		};
	};
	const cards = plural(n, 'card', 'cards');

	switch (first.type) {
		case 'card.created':
			return { lead: 'created', count: cards, subject: null, tail: null };
		case 'card.archived':
			return { lead: 'archived', count: cards, subject: null, tail: null };
		case 'card.unarchived':
			return { lead: 'restored', count: cards, subject: null, tail: null };
		case 'card.labeled':
		case 'card.unlabeled': {
			const lead = first.type === 'card.labeled' ? 'labelled' : 'unlabelled';
			// One label for the whole run is worth naming; a mix is not one thing.
			const labelIds = new Set(items.map((item) => (item.data as ActivityData | null)?.labelId));
			const label = labelIds.size === 1 ? nameOf(data.labelId) : null;
			return { lead, count: cards, subject: null, tail: label };
		}
		case 'card.moved': {
			if (!data.to) return { lead: 'took', count: cards, subject: null, tail: 'off the board' };
			const to = nameOf(data.to.columnId);
			return { lead: 'moved', count: cards, subject: null, tail: to ? `to ${to}` : null };
		}
		case 'card.doc_linked':
		case 'card.doc_unlinked': {
			const linked = first.type === 'card.doc_linked';
			const lead = linked ? 'linked' : 'unlinked';
			if (context === 'card')
				return { lead, count: plural(n, 'document', 'documents'), subject: null, tail: null };
			const target = context === 'doc' ? 'this document' : (nameOf(data.docId) ?? 'a document');
			return { lead, count: cards, subject: null, tail: `${linked ? 'to' : 'from'} ${target}` };
		}
		case 'attachment.added':
			return {
				lead: 'attached',
				count: plural(n, 'file', 'files'),
				subject: subjectOf('to'),
				tail: null
			};
		case 'doc.edited': {
			// Newest first, so the range reads oldest to newest from the ends.
			const versions = items
				.map((item) => (item.data as ActivityData | null)?.version)
				.filter((v): v is number => v !== undefined);
			const range =
				versions.length > 1 ? `· v${Math.min(...versions)} to v${Math.max(...versions)}` : null;
			if (context === 'card')
				return {
					lead: 'made',
					count: plural(n, 'edit', 'edits'),
					subject: null,
					tail: `to the description ${range ?? ''}`.trim()
				};
			return {
				lead: 'made',
				count: plural(n, 'edit', 'edits'),
				subject: subjectOf('to'),
				tail: range
			};
		}
		default:
			return { lead: first.type, count: plural(n, 'time', 'times'), subject: null, tail: null };
	}
}

/**
 * Fold runs of like events into single rows.
 *
 * Only NEIGHBOURS group (the feed is newest first, and a run broken by
 * someone else's event stays broken, so the order of what happened is never
 * rewritten), only events by the same person within `GROUP_GAP_MS` of each
 * other, and only kinds whose sentence still reads true of the whole run (see
 * `groupKey`). A run shorter than `GROUP_MIN` stays as separate rows.
 */
export function groupFeed(items: readonly FeedItemView[], context: FeedContext): FeedRow[] {
	const rows: FeedRow[] = [];
	let run: FeedItemView[] = [];
	let runKey: string | null = null;

	const flush = () => {
		if (run.length >= GROUP_MIN) {
			rows.push({ kind: 'group', items: run, phrase: groupPhrase(run, context) });
		} else {
			for (const item of run) rows.push({ kind: 'one', item });
		}
		run = [];
		runKey = null;
	};

	for (const item of items) {
		const key = groupKey(item, context);
		const previous = run[run.length - 1];
		const close =
			previous !== undefined &&
			Math.abs(Date.parse(previous.createdAt) - Date.parse(item.createdAt)) <= GROUP_GAP_MS;
		if (key !== null && key === runKey && close) {
			run.push(item);
			continue;
		}
		flush();
		if (key === null) {
			rows.push({ kind: 'one', item });
			continue;
		}
		run = [item];
		runKey = key;
	}
	flush();
	return rows;
}
