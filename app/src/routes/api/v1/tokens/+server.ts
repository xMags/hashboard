import { IssueToken } from '$lib/server/api-schemas';
import { actorOf, api, created, parseDate, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { issueToken, listTokens } from '$lib/server/services/tokens';

export const GET = api((event) => listTokens(db, actorOf(event)));

// The raw token appears in this response exactly once and is never stored.
export const POST = api(async (event) => {
	const body = await readBody(event, IssueToken);
	const { raw, token } = issueToken(db, actorOf(event), {
		name: body.name,
		principalId: body.principalId,
		expiresAt: parseDate(body.expiresAt) ?? undefined
	});
	return created({ raw, token });
});
