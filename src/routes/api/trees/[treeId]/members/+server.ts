import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const { results } = await db
		.prepare('SELECT email, role, created_at FROM tree_members WHERE tree_id = ? ORDER BY created_at ASC')
		.bind(treeId)
		.all<{ email: string; role: 'owner' | 'writer' | 'reader'; created_at: number }>();

	return json({
		members: results.map((r) => ({
			id: r.email,
			type: 'user',
			role: r.role,
			emailAddress: r.email
		}))
	});
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as { email?: unknown; role?: unknown } | null;
	const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
	const role = body?.role === 'writer' || body?.role === 'reader' ? body.role : null;
	if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !role) {
		error(400, 'invalid_member');
	}
	if (email === session.email.toLowerCase()) {
		error(400, 'cannot_modify_owner');
	}

	await db
		.prepare(
			`INSERT INTO tree_members (tree_id, email, role, invited_by, created_at)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (tree_id, email) DO UPDATE SET role = excluded.role WHERE tree_members.role != 'owner'`
		)
		.bind(treeId, email, role, session.email.toLowerCase(), Date.now())
		.run();

	return json({ ok: true });
};

export const DELETE: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as { email?: unknown } | null;
	const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
	if (!email) error(400, 'invalid_email');

	await db.prepare("DELETE FROM tree_members WHERE tree_id = ? AND email = ? AND role != 'owner'").bind(treeId, email).run();
	return json({ ok: true });
};
