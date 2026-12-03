import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireSession } from '#lib/server/db.js';
import { getEnv } from '#lib/server/session.js';
import { generateOtp, hashIp, normalizePhone, sendWaOtp } from '#lib/server/wa.js';

const COOLDOWN_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_PER_HOUR = 5;
const OTP_TTL_MS = 5 * 60_000;

export const POST: RequestHandler = async (event) => {
	const { db, user } = await requireSession(event, true);
	const env = getEnv(event);

	const body = (await event.request.json().catch(() => null)) as { phone?: unknown } | null;
	const phone = typeof body?.phone === 'string' ? normalizePhone(body.phone) : null;
	if (!phone) error(400, 'invalid_phone');
	if (user.phone === phone) error(400, 'same_phone');

	// Block if this phone is already linked to a different Google-backed account
	const conflict = await db
		.prepare("SELECT email FROM users WHERE phone = ? AND email != ? AND email NOT LIKE 'wa:%' LIMIT 1")
		.bind(phone, user.email)
		.first<{ email: string }>();
	if (conflict) error(409, 'phone_in_use');

	const now = Date.now();
	const recent = await db
		.prepare('SELECT created_at FROM otp_codes WHERE phone = ? AND created_at > ? ORDER BY created_at DESC')
		.bind(phone, now - HOUR_MS)
		.all<{ created_at: number }>();

	if (recent.results.length >= MAX_PER_HOUR) error(429, 'rate_limited');
	const latest = recent.results[0];
	if (latest && now - latest.created_at < COOLDOWN_MS) {
		const retryAfter = Math.ceil((COOLDOWN_MS - (now - latest.created_at)) / 1000);
		return json({ error: 'cooldown', retryAfter }, { status: 429 });
	}

	const code = generateOtp();
	const ipHash = await hashIp(event.getClientAddress?.() ?? event.request.headers.get('cf-connecting-ip'));

	await db
		.prepare('INSERT INTO otp_codes (id, phone, code, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?)')
		.bind(crypto.randomUUID(), phone, code, now + OTP_TTL_MS, now)
		.run();

	const delivery = await sendWaOtp(env.WA_GATEWAY_URL, env.WA_GATEWAY_TOKEN, phone, code);
	await db
		.prepare('INSERT INTO otp_logs (id, phone, code, status, provider_response, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(crypto.randomUUID(), phone, code, delivery.ok ? 'sent' : 'failed', delivery.response, ipHash, now)
		.run();

	return json({ ok: true, sent: delivery.ok, expiresIn: Math.floor(OTP_TTL_MS / 1000) });
};
