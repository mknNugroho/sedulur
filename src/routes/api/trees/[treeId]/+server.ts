import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	const role = await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const [row, memberRow] = await Promise.all([
		db
			.prepare('SELECT id, name, home_person_id, owner_email, created_at FROM trees WHERE id = ?')
			.bind(treeId)
			.first<{
				id: string;
				name: string;
				home_person_id: string | null;
				owner_email: string;
				created_at: number;
			}>(),
		db
			.prepare('SELECT claimed_person_id FROM tree_members WHERE tree_id = ? AND email = ?')
			.bind(treeId, session.email.toLowerCase())
			.first<{ claimed_person_id: string | null }>()
	]);
	if (!row) error(404, 'not_found');

	return json({
		tree: {
			id: row.id,
			name: row.name,
			homePersonId: row.home_person_id ?? undefined,
			claimedPersonId: memberRow?.claimed_person_id ?? undefined,
			ownerEmail: row.owner_email,
			createdAt: row.created_at,
			role
		}
	});
};

export const PATCH: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer']);

	const body = (await event.request.json().catch(() => null)) as { name?: unknown; homePersonId?: unknown } | null;
	const updates: string[] = [];
	const values: unknown[] = [];

	if (typeof body?.name === 'string' && body.name.trim()) {
		updates.push('name = ?');
		values.push(body.name.trim().slice(0, 120));
	}
	if (typeof body?.homePersonId === 'string') {
		updates.push('home_person_id = ?');
		values.push(body.homePersonId || null);
	}
	if (!updates.length) return json({ ok: true });

	updates.push('updated_at = ?');
	values.push(Date.now(), treeId);

	await db.prepare(`UPDATE trees SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run();
	return json({ ok: true });
};
