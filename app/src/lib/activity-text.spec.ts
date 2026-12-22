import { describe, expect, it } from 'vitest';
import { groupFeed } from './activity-text';
import type { FeedItemView } from './types';

let seq = 0;
/** A feed event, newest-first order being the caller's job. */
function ev(
	type: string,
	opts: {
		actor?: string;
		at?: string;
		data?: Record<string, unknown>;
		subject?: FeedItemView['subject'];
	} = {}
): FeedItemView {
	seq++;
	return {
		id: `e${seq}`,
		type,
		actorId: opts.actor ?? 'dev',
		createdAt: opts.at ?? '2026-12-11T10:00:00.000Z',
		data: opts.data ?? {},
		subject: opts.subject ?? { type: 'card', id: `c${seq}`, title: `Card ${seq}` },
		names: { d1: 'Spec', col: 'Review' }
	};
}

const linked = (opts: Parameters<typeof ev>[1] = {}) =>
	ev('card.doc_linked', { ...opts, data: { docId: 'd1' } });

describe('groupFeed', () => {
	it('folds a run of links into one row phrased for the document', () => {
		const rows = groupFeed([linked(), linked(), linked(), linked()], 'doc');
		expect(rows).toHaveLength(1);
		const [row] = rows;
		expect(row.kind).toBe('group');
		if (row.kind !== 'group') return;
		expect(row.items).toHaveLength(4);
		expect(row.phrase).toEqual({
			lead: 'linked',
			count: '4 cards',
			subject: null,
			tail: 'to this document'
		});
	});

	it('names the document in a feed that is not scoped to it', () => {
		const [row] = groupFeed([linked(), linked(), linked()], 'global');
		expect(row.kind === 'group' && row.phrase.tail).toBe('to Spec');
	});

	it('leaves a run shorter than three as separate rows', () => {
		const rows = groupFeed([linked(), linked()], 'doc');
		expect(rows.map((row) => row.kind)).toEqual(['one', 'one']);
	});

	it('never groups across another person, another kind, or a long gap', () => {
		const rows = groupFeed(
			[
				linked(),
				linked(),
				linked({ actor: 'claude' }),
				linked(),
				ev('card.created'),
				linked(),
				linked({ at: '2026-12-11T09:00:00.000Z' })
			],
			'doc'
		);
		expect(rows.every((row) => row.kind === 'one')).toBe(true);
	});

	it('keeps events of kinds that do not group as they are, in order', () => {
		const comment = ev('comment.added');
		const rows = groupFeed([linked(), linked(), linked(), comment], 'doc');
		expect(rows.map((row) => row.kind)).toEqual(['group', 'one']);
		expect(rows[1].kind === 'one' && rows[1].item).toBe(comment);
	});

	it('only groups moves to the same column', () => {
		const to = (columnId: string) => ev('card.moved', { data: { to: { columnId } } });
		const rows = groupFeed([to('col'), to('col'), to('col'), to('other')], 'board');
		expect(rows.map((row) => row.kind)).toEqual(['group', 'one']);
		expect(rows[0].kind === 'group' && rows[0].phrase).toMatchObject({
			lead: 'moved',
			count: '3 cards',
			tail: 'to Review'
		});
	});

	it('folds a run of labels, naming the label only when it is the same one', () => {
		const labelled = (labelId: string) => ev('card.labeled', { data: { labelId } });
		const phraseOf = (...ids: string[]) => {
			const [row] = groupFeed(ids.map(labelled), 'global');
			return row.kind === 'group' ? row.phrase : null;
		};
		expect(phraseOf('d1', 'd1', 'd1')).toMatchObject({ count: '3 cards', tail: 'Spec' });
		expect(phraseOf('d1', 'col', 'd1')).toMatchObject({ lead: 'labelled', tail: null });
	});

	it('sums edits to one document with their version range', () => {
		const doc = { type: 'doc' as const, id: 'd1', title: 'Spec' };
		const edit = (version: number) => ev('doc.edited', { subject: doc, data: { version } });
		const [inDoc] = groupFeed([edit(12), edit(11), edit(10)], 'doc');
		expect(inDoc.kind === 'group' && inDoc.phrase).toEqual({
			lead: 'made',
			count: '3 edits',
			subject: null,
			tail: '· v10 to v12'
		});
		const [global] = groupFeed([edit(12), edit(11), edit(10)], 'global');
		expect(global.kind === 'group' && global.phrase.subject).toEqual({
			prefix: 'to',
			label: 'Spec',
			href: '/docs/d1'
		});
	});
});
