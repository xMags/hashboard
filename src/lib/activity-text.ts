import { routes } from '$lib/routes';
import type { ResolvedPathname } from '$app/types';
import type { FeedItemView, Visibility } from '$lib/types';

/**
 * Where the feed is being shown. In a card's own feed the card is implicit —
 * "moved this card to Review" rather than repeating its title on every row —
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

	/** "this card" / "this board" — the noun that replaces an implicit subject. */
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
			// data.docId — phrased from whichever side is looking.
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
			// The version is the point of this event — it is what an agent
			// round-trips as baseVersion — so it is always shown.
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
