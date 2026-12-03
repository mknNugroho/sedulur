import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { mergeUserAccount, requireSession } from '#lib/server/db.js';
import { SESSION_COOKIE, cookieOptions, getEnv, seal, type Session } from '#lib/server/session.js';
import { hashIp, normalizePhone } from '#lib/server/wa.js';

const MAX_ATTEMPTS = 5;

export const POST: RequestHandler = async (event) => {
	const { session, db, user } = await requireSession(event, true);
	const env = getEnv(event);

	const body = (await event.request.json().catch(() => null)) as { phone?: unknown; code?: unknown } | null;
	const phone = typeof body?.phone === 'string' ? normalizePhone(body.phone) : null;
	const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '') : '';
	if (!phone || code.length !== 6) error(400, 'invalid_otp');

	const conflict = await db
		.prepare("SELECT email FROM users WHERE phone = ? AND email != ? AND email NOT LIKE 'wa:%' LIMIT 1")
		.bind(phone, user.email)
		.first<{ email: string }>();
	if (conflict) error(409, 'phone_in_use');

	const now = Date.now();
	const ipHash = await hashIp(event.getClientAddress?.() ?? event.request.headers.get('cf-connecting-ip'));

	const row = await db
		.prepare('SELECT id, code, expires_at, attempts FROM otp_codes WHERE phone = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1')
		.bind(phone)
		.first<{ id: string; code: string; expires_at: number; attempts: number }>();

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
			.bind(crypto.randomUUID(), phone, code, 'verified', 'profile_link', ipHash, now)
	]);

	// If a standalone WA-only account exists for this phone, merge it into the current account
	const dupWa = await db
		.prepare("SELECT email FROM users WHERE (phone = ? OR email = ?) AND email != ? AND email LIKE 'wa:%' LIMIT 1")
		.bind(phone, `wa:${phone}`, user.email)
		.first<{ email: string }>();
	if (dupWa) {
		await mergeUserAccount(db, dupWa.email, user.email);
	}

	await db.prepare('UPDATE users SET phone = ? WHERE email = ?').bind(phone, user.email).run();

	const updatedSession: Session = { ...session, phone };
	event.cookies.set(SESSION_COOKIE, await seal(env.SESSION_SECRET, updatedSession, 'session'), cookieOptions(event, 60 * 60 * 24 * 180));

	return json({
		user: {
			email: user.email,
			name: user.name ?? undefined,
			picture: user.picture ?? undefined,
			phone,
			authProvider: (user.auth_provider ?? 'google') as 'google' | 'whatsapp',
			role: user.role,
			status: user.status
		}
	});
};
