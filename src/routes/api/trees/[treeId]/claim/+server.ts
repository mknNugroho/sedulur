import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';

export const PATCH: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const body = (await event.request.json().catch(() => null)) as { personId?: unknown } | null;
	if (!body || (body.personId !== null && typeof body.personId !== 'string')) {
		error(400, 'invalid_payload');
	}
	const personId = typeof body.personId === 'string' && body.personId.trim() ? body.personId.trim() : null;

	await db
		.prepare('UPDATE tree_members SET claimed_person_id = ? WHERE tree_id = ? AND email = ?')
		.bind(personId, treeId, session.email.toLowerCase())
		.run();

	return json({ ok: true, claimedPersonId: personId ?? undefined });
};
