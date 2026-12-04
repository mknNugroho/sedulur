import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';
import { normalizePhone } from '#lib/server/wa.js';

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const { results } = await db
		.prepare(
			`SELECT tm.email, tm.role, tm.created_at, u.name, u.phone
			 FROM tree_members tm
			 LEFT JOIN users u ON u.email = tm.email
			 WHERE tm.tree_id = ?
			 ORDER BY tm.created_at ASC`
		)
		.bind(treeId)
		.all<{ email: string; role: 'owner' | 'writer' | 'reader'; created_at: number; name: string | null; phone: string | null }>();

	return json({
		members: results.map((r) => {
			const isWa = r.email.startsWith('wa:');
			const phone = r.phone || (isWa ? r.email.slice(3) : undefined);
			return {
				id: r.email,
				type: 'user',
				role: r.role,
				emailAddress: r.email,
				displayName: r.name || (isWa && phone ? `+${phone}` : r.email),
				...(phone ? { phone } : {})
			};
		})
	});
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as {
		identifier?: unknown;
		email?: unknown;
		role?: unknown;
	} | null;
	const raw = (typeof body?.identifier === 'string' ? body.identifier : typeof body?.email === 'string' ? body.email : '').trim();
	const role = body?.role === 'writer' || body?.role === 'reader' ? body.role : null;
	if (!raw || !role) {
		error(400, 'invalid_member');
	}

	let targetKey: string;
	if (raw.includes('@')) {
		const email = raw.toLowerCase();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			error(400, 'invalid_member');
		}
		targetKey = email;
	} else {
		const phone = normalizePhone(raw);
		if (!phone) {
			error(400, 'invalid_member');
		}
		if (session.phone && normalizePhone(session.phone) === phone) {
			error(400, 'cannot_modify_owner');
		}
		const localPhone = phone.startsWith('62') ? `0${phone.slice(2)}` : phone;
		const existing = await db
			.prepare(
				`SELECT email FROM users
				 WHERE phone IN (?, ?, ?) OR email = ?
				 ORDER BY CASE WHEN role = 'superadmin' THEN 0 WHEN status = 'approved' THEN 1 WHEN email NOT LIKE 'wa:%' THEN 2 ELSE 3 END
				 LIMIT 1`
			)
			.bind(phone, localPhone, `+${phone}`, `wa:${phone}`)
			.first<{ email: string }>();
		targetKey = existing?.email ?? `wa:${phone}`;
	}

	if (targetKey === session.email.toLowerCase()) {
		error(400, 'cannot_modify_owner');
	}

	await db
		.prepare(
			`INSERT INTO tree_members (tree_id, email, role, invited_by, created_at)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (tree_id, email) DO UPDATE SET role = excluded.role WHERE tree_members.role != 'owner'`
		)
		.bind(treeId, targetKey, role, session.email.toLowerCase(), Date.now())
		.run();

	return json({ ok: true, member: targetKey });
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
