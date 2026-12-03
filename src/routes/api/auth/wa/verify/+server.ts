import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ensureUser, getDb } from '#lib/server/db.js';
import { SESSION_COOKIE, cookieOptions, getEnv, isSameOriginRequest, seal, type Session } from '#lib/server/session.js';
import { hashIp, normalizePhone, notifyNewPendingUser } from '#lib/server/wa.js';

const MAX_ATTEMPTS = 5;

export const POST: RequestHandler = async (event) => {
	if (!isSameOriginRequest(event)) error(403, 'forbidden');
	const env = getEnv(event);
	if (!env.SESSION_SECRET) error(503, 'not_configured');

	const body = (await event.request.json().catch(() => null)) as {
		phone?: unknown;
		code?: unknown;
		name?: unknown;
	} | null;

	const phone = typeof body?.phone === 'string' ? normalizePhone(body.phone) : null;
	const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '') : '';
	const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : undefined;
	if (!phone || code.length !== 6) error(400, 'invalid_otp');

	const db = await getDb(event);
	const now = Date.now();
	const ipHash = await hashIp(event.getClientAddress?.() ?? event.request.headers.get('cf-connecting-ip'));

	const row = await db
		.prepare('SELECT id, code, expires_at, attempts, used_at FROM otp_codes WHERE phone = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1')
		.bind(phone)
		.first<{ id: string; code: string; expires_at: number; attempts: number; used_at: number | null }>();

	if (!row) error(400, 'otp_not_found');
	if (row.expires_at < now || row.attempts >= MAX_ATTEMPTS) {
		await db
			.prepare('INSERT INTO otp_logs (id, phone, code, status, provider_response, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.bind(crypto.randomUUID(), phone, code, 'expired', row.attempts >= MAX_ATTEMPTS ? 'max_attempts' : 'expired', ipHash, now)
			.run();
		error(400, 'otp_expired');
	}

	if (row.code !== code) {
		await db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
		error(400, 'otp_mismatch');
	}

	await db.batch([
		db.prepare('UPDATE otp_codes SET used_at = ? WHERE id = ?').bind(now, row.id),
		db
			.prepare('INSERT INTO otp_logs (id, phone, code, status, provider_response, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.bind(crypto.randomUUID(), phone, code, 'verified', 'ok', ipHash, now)
	]);

	// Reuse existing user linked to this phone (preferring superadmin / approved / Google-linked accounts)
	const localPhone = phone.startsWith('62') ? `0${phone.slice(2)}` : phone;
	const existingByPhone = await db
		.prepare(
			`SELECT email FROM users
			 WHERE phone IN (?, ?, ?) OR email = ?
			 ORDER BY CASE WHEN role = 'superadmin' THEN 0 WHEN status = 'approved' THEN 1 WHEN email NOT LIKE 'wa:%' THEN 2 ELSE 3 END
			 LIMIT 1`
		)
		.bind(phone, localPhone, `+${phone}`, `wa:${phone}`)
		.first<{ email: string }>();
	const userKey = existingByPhone?.email ?? `wa:${phone}`;

	const session: Session = {
		email: userKey,
		name: name || (existingByPhone ? undefined : phone),
		phone,
		provider: 'wa'
	};
	const wasNew = !existingByPhone && !(await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(userKey).first());
	const dbUser = await ensureUser(db, env.SUPERADMIN_EMAIL, session, true);
	if (wasNew && dbUser.status === 'pending') {
		const task = notifyNewPendingUser(db, env.WA_GATEWAY_URL, env.WA_GATEWAY_TOKEN, dbUser, event.url.origin);
		if (event.platform?.ctx?.waitUntil) event.platform.ctx.waitUntil(task);
		else void task;
	}
	const sealedSession: Session = {
		email: dbUser.email,
		name: dbUser.name ?? session.name,
		picture: dbUser.picture ?? undefined,
		phone: dbUser.phone ?? phone,
		provider: 'wa'
	};
	event.cookies.set(SESSION_COOKIE, await seal(env.SESSION_SECRET, sealedSession, 'session'), cookieOptions(event, 60 * 60 * 24 * 180));

	return json({
		ok: true,
		user: {
			email: dbUser.email,
			name: dbUser.name ?? session.name,
			picture: dbUser.picture ?? undefined,
			phone: dbUser.phone ?? phone,
			authProvider: (dbUser.auth_provider ?? 'whatsapp') as 'google' | 'whatsapp',
			role: dbUser.role,
			status: dbUser.status
		}
	});
};
