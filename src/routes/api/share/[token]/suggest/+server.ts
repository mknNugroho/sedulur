import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ulid } from 'ulid';
import { getDb } from '#lib/server/db.js';
import { getEnv } from '#lib/server/session.js';
import { hashIp, notifyNewSuggestion } from '#lib/server/wa.js';

const HOUR_MS = 3_600_000;
const MAX_GUEST_SUGGESTIONS_PER_HOUR = 5;

export const POST: RequestHandler = async (event) => {
	const db = await getDb(event);
	const share = await db
		.prepare('SELECT token, tree_id, access_code, allow_suggestions, expires_at, revoked_at FROM public_shares WHERE token = ?')
		.bind(event.params.token)
		.first<{
			token: string;
			tree_id: string;
			access_code: string | null;
			allow_suggestions: number;
			expires_at: number | null;
			revoked_at: number | null;
		}>();

	const now = Date.now();
	if (!share || share.revoked_at) error(404, 'share_not_found');
	if (share.expires_at && share.expires_at < now) error(410, 'share_expired');
	if (share.allow_suggestions === 0) error(403, 'suggestions_disabled');

	const body = (await event.request.json().catch(() => null)) as {
		accessCode?: unknown;
		personId?: unknown;
		guestName?: unknown;
		guestPhone?: unknown;
		givenName?: unknown;
		sex?: unknown;
		living?: unknown;
		message?: unknown;
	} | null;

	const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
	if (share.access_code && accessCode !== share.access_code) error(403, 'invalid_code');

	const personId = typeof body?.personId === 'string' ? body.personId.trim() : '';
	const guestName = typeof body?.guestName === 'string' ? body.guestName.trim().slice(0, 80) : '';
	const guestPhone = typeof body?.guestPhone === 'string' ? body.guestPhone.trim().slice(0, 30) : '';
	const note = typeof body?.message === 'string' ? body.message.trim().slice(0, 400) : '';
	if (!personId || !guestName) error(400, 'invalid_suggestion');

	const patch: Record<string, unknown> = {};
	if (typeof body?.givenName === 'string' && body.givenName.trim()) {
		patch.givenName = body.givenName.trim().slice(0, 100);
	}
	if (body?.sex === 'M' || body?.sex === 'F' || body?.sex === 'U') {
		patch.sex = body.sex;
	}
	if (typeof body?.living === 'boolean') {
		patch.living = body.living;
	}
	if (!Object.keys(patch).length && !note) error(400, 'empty_suggestion');

	const ipHash = (await hashIp(event.getClientAddress?.() ?? event.request.headers.get('cf-connecting-ip'))) ?? 'anon';
	const author = `guest:${ipHash}`;
	const recent = await db
		.prepare('SELECT COUNT(*) AS n FROM suggestions WHERE tree_id = ? AND author = ? AND created_at > ?')
		.bind(share.tree_id, author, now - HOUR_MS)
		.first<{ n: number }>();
	if ((recent?.n ?? 0) >= MAX_GUEST_SUGGESTIONS_PER_HOUR) error(429, 'rate_limited');

	const authorName = `${guestName} (Tamu)`;
	const fullMessage = [note, guestPhone ? `WA: ${guestPhone}` : ''].filter(Boolean).join(' · ') || null;
	const op = {
		id: ulid(),
		k: 'person',
		e: personId,
		p: patch,
		h: `${now.toString(36)}:0000:guest`,
		a: author
	};

	await db
		.prepare(
			`INSERT INTO suggestions (id, tree_id, author, author_name, message, ops, status, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
		)
		.bind(ulid(), share.tree_id, author, authorName, fullMessage, JSON.stringify([op]), now)
		.run();

	const env = getEnv(event);
	const task = notifyNewSuggestion(
		db,
		env.WA_GATEWAY_URL,
		env.WA_GATEWAY_TOKEN,
		share.tree_id,
		authorName,
		fullMessage,
		event.url.origin
	);
	if (event.platform?.ctx?.waitUntil) event.platform.ctx.waitUntil(task);
	else void task;

	return json({ ok: true });
};
