import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';
import { randomString } from '#lib/server/session.js';

type ShareRow = {
	token: string;
	tree_id: string;
	access_code: string | null;
	hide_private: number;
	hide_living: number;
	allow_suggestions: number;
	expires_at: number | null;
	view_count: number;
	revoked_at: number | null;
	created_at: number;
};

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const { results } = await db
		.prepare('SELECT token, tree_id, access_code, hide_private, hide_living, allow_suggestions, expires_at, view_count, revoked_at, created_at FROM public_shares WHERE tree_id = ? ORDER BY created_at DESC LIMIT 30')
		.bind(treeId)
		.all<ShareRow>();

	return json({
		shares: results.map((r) => ({
			token: r.token,
			hasCode: !!r.access_code,
			accessCode: r.access_code ?? undefined,
			hidePrivate: r.hide_private === 1,
			hideLiving: r.hide_living !== 0,
			allowSuggestions: r.allow_suggestions !== 0,
			expiresAt: r.expires_at ?? undefined,
			viewCount: r.view_count,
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
		accessCode?: unknown;
		hidePrivate?: unknown;
		hideLiving?: unknown;
		allowSuggestions?: unknown;
		expiresInHours?: unknown;
	} | null;

	const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim().slice(0, 24) || null : null;
	const hidePrivate = body?.hidePrivate === false ? 0 : 1;
	const hideLiving = body?.hideLiving === false ? 0 : 1;
	const allowSuggestions = body?.allowSuggestions === false ? 0 : 1;
	const hours = typeof body?.expiresInHours === 'number' && Number.isFinite(body.expiresInHours) && body.expiresInHours > 0 ? body.expiresInHours : null;

	const now = Date.now();
	const expiresAt = hours ? now + Math.round(hours * 3_600_000) : null;
	const token = randomString(12);

	await db
		.prepare('INSERT INTO public_shares (token, tree_id, access_code, hide_private, hide_living, allow_suggestions, expires_at, view_count, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)')
		.bind(token, treeId, accessCode, hidePrivate, hideLiving, allowSuggestions, expiresAt, session.email.toLowerCase(), now)
		.run();

	return json({
		share: {
			token,
			hasCode: !!accessCode,
			accessCode: accessCode ?? undefined,
			hidePrivate: hidePrivate === 1,
			hideLiving: hideLiving === 1,
			allowSuggestions: allowSuggestions === 1,
			expiresAt: expiresAt ?? undefined,
			viewCount: 0,
			createdAt: now
		}
	});
};

export const DELETE: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner']);

	const body = (await event.request.json().catch(() => null)) as { token?: unknown } | null;
	const token = typeof body?.token === 'string' ? body.token.trim() : '';
	if (!token) error(400, 'invalid_token');

	await db.prepare('UPDATE public_shares SET revoked_at = ? WHERE token = ? AND tree_id = ?').bind(Date.now(), token, treeId).run();
	return json({ ok: true });
};
