import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function makeInviteCode(): string {
	const bytes = new Uint8Array(6);
	crypto.getRandomValues(bytes);
	let s = '';
	for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
	return `${s.slice(0, 3)}-${s.slice(3)}`;
}

type InviteRow = {
	code: string;
	tree_id: string;
	role: 'writer' | 'reader';
	max_uses: number | null;
	used_count: number;
	expires_at: number | null;
	created_by: string;
	revoked_at: number | null;
	created_at: number;
};

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const { results } = await db
		.prepare('SELECT code, tree_id, role, max_uses, used_count, expires_at, created_by, revoked_at, created_at FROM tree_invite_codes WHERE tree_id = ? ORDER BY created_at DESC LIMIT 30')
		.bind(treeId)
		.all<InviteRow>();

	return json({
		invites: results.map((r) => ({
			code: r.code,
			role: r.role,
			maxUses: r.max_uses ?? undefined,
			usedCount: r.used_count,
			expiresAt: r.expires_at ?? undefined,
			revokedAt: r.revoked_at ?? undefined,
			createdAt: r.created_at
		}))
	});
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as {
		role?: unknown;
		maxUses?: unknown;
		expiresInHours?: unknown;
	} | null;

	const role = body?.role === 'writer' ? 'writer' : 'reader';
	const maxUses = typeof body?.maxUses === 'number' && Number.isInteger(body.maxUses) && body.maxUses > 0 ? body.maxUses : null;
	const hours = typeof body?.expiresInHours === 'number' && Number.isFinite(body.expiresInHours) && body.expiresInHours > 0 ? body.expiresInHours : null;

	const now = Date.now();
	const expiresAt = hours ? now + Math.round(hours * 3_600_000) : null;
	const code = makeInviteCode();

	await db
		.prepare('INSERT INTO tree_invite_codes (code, tree_id, role, max_uses, used_count, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)')
		.bind(code, treeId, role, maxUses, expiresAt, session.email.toLowerCase(), now)
		.run();

	return json({
		invite: {
			code,
			role,
			maxUses: maxUses ?? undefined,
			usedCount: 0,
			expiresAt: expiresAt ?? undefined,
			createdAt: now
		}
	});
};

export const DELETE: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as { code?: unknown } | null;
	const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
	if (!code) error(400, 'invalid_code');

	await db.prepare('UPDATE tree_invite_codes SET revoked_at = ? WHERE code = ? AND tree_id = ?').bind(Date.now(), code, treeId).run();
	return json({ ok: true });
};
