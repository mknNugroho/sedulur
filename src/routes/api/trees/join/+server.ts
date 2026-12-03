import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth } from '#lib/server/db.js';

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const body = (await event.request.json().catch(() => null)) as { code?: unknown } | null;
	const raw = typeof body?.code === 'string' ? body.code.trim().toUpperCase().replace(/\s+/g, '') : '';
	if (!raw) error(400, 'invalid_code');

	const now = Date.now();
	const invite = await db
		.prepare('SELECT code, tree_id, role, max_uses, used_count, expires_at, created_by, revoked_at FROM tree_invite_codes WHERE code = ?')
		.bind(raw)
		.first<{
			code: string;
			tree_id: string;
			role: 'writer' | 'reader';
			max_uses: number | null;
			used_count: number;
			expires_at: number | null;
			created_by: string;
			revoked_at: number | null;
		}>();

	if (!invite || invite.revoked_at) error(404, 'invite_not_found');
	if (invite.expires_at && invite.expires_at < now) error(410, 'invite_expired');
	if (invite.max_uses && invite.used_count >= invite.max_uses) error(410, 'invite_limit_reached');

	const email = session.email.toLowerCase();
	const existing = await db
		.prepare('SELECT role FROM tree_members WHERE tree_id = ? AND email = ?')
		.bind(invite.tree_id, email)
		.first<{ role: string }>();

	if (!existing) {
		await db.batch([
			db
				.prepare('INSERT INTO tree_members (tree_id, email, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)')
				.bind(invite.tree_id, email, invite.role, invite.created_by, now),
			db.prepare('UPDATE tree_invite_codes SET used_count = used_count + 1 WHERE code = ?').bind(invite.code)
		]);
	}

	const tree = await db
		.prepare('SELECT id, name, home_person_id, owner_email, created_at FROM trees WHERE id = ?')
		.bind(invite.tree_id)
		.first<{ id: string; name: string; home_person_id: string | null; owner_email: string; created_at: number }>();
	if (!tree) error(404, 'tree_not_found');

	return json({
		tree: {
			id: tree.id,
			name: tree.name,
			homePersonId: tree.home_person_id ?? undefined,
			ownerEmail: tree.owner_email,
			createdAt: tree.created_at,
			role: (existing?.role ?? invite.role) as 'owner' | 'writer' | 'reader'
		}
	});
};
