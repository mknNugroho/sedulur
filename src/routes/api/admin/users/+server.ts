import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireSuperadmin, type UserRow, type UserStatus } from '#lib/server/db.js';

const ALLOWED_STATUS = new Set<UserStatus>(['approved', 'rejected', 'suspended']);

export const GET: RequestHandler = async (event) => {
	const { db } = await requireSuperadmin(event);
	const [usersRes, treesRow, membersRow] = await Promise.all([
		db
			.prepare(
				`SELECT email, name, picture, phone, auth_provider, role, status, note, created_at, approved_at, approved_by, last_login_at
				 FROM users
				 ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'suspended' THEN 2 ELSE 3 END, created_at DESC`
			)
			.all<UserRow>(),
		db.prepare('SELECT COUNT(*) as n FROM trees').first<{ n: number }>(),
		db.prepare('SELECT COUNT(*) as n FROM tree_members').first<{ n: number }>()
	]);

	return json({
		users: usersRes.results.map((u) => ({
			email: u.email,
			name: u.name ?? undefined,
			picture: u.picture ?? undefined,
			phone: u.phone ?? undefined,
			authProvider: u.auth_provider ?? 'google',
			role: u.role,
			status: u.status,
			note: u.note ?? undefined,
			createdAt: u.created_at,
			approvedAt: u.approved_at ?? undefined,
			approvedBy: u.approved_by ?? undefined,
			lastLoginAt: u.last_login_at
		})),
		stats: {
			trees: treesRow?.n ?? 0,
			members: membersRow?.n ?? 0
		}
	});
};

export const PATCH: RequestHandler = async (event) => {
	const { db, user: admin } = await requireSuperadmin(event, true);
	const body = (await event.request.json().catch(() => null)) as {
		email?: unknown;
		status?: unknown;
		note?: unknown;
	} | null;

	const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
	const status = typeof body?.status === 'string' ? (body.status as UserStatus) : null;
	const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) || null : null;

	if (!email || !status || !ALLOWED_STATUS.has(status)) {
		error(400, 'invalid_payload');
	}

	const target = await db.prepare('SELECT email, role, approved_at FROM users WHERE email = ?').bind(email).first<{
		email: string;
		role: string;
		approved_at: number | null;
	}>();
	if (!target) error(404, 'user_not_found');
	if (target.role === 'superadmin') error(400, 'cannot_modify_superadmin');

	const now = Date.now();
	const approvedAt = status === 'approved' ? (target.approved_at ?? now) : target.approved_at;
	await db
		.prepare('UPDATE users SET status = ?, note = COALESCE(?, note), approved_at = ?, approved_by = ? WHERE email = ?')
		.bind(status, note, approvedAt, admin.email, email)
		.run();

	return json({ ok: true });
};
