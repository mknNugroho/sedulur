import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '#lib/server/db.js';
import { getEnv, isSameOriginRequest } from '#lib/server/session.js';
import { generateOtp, hashIp, normalizePhone, sendWaOtp } from '#lib/server/wa.js';

const COOLDOWN_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_PER_HOUR = 5;
const OTP_TTL_MS = 5 * 60_000;

export const POST: RequestHandler = async (event) => {
	if (!isSameOriginRequest(event)) error(403, 'forbidden');
	const env = getEnv(event);
	if (!env.SESSION_SECRET) error(503, 'not_configured');

	const body = (await event.request.json().catch(() => null)) as { phone?: unknown } | null;
	const phone = typeof body?.phone === 'string' ? normalizePhone(body.phone) : null;
	if (!phone) error(400, 'invalid_phone');

	const db = await getDb(event);
	const now = Date.now();

	const recent = await db
		.prepare('SELECT created_at FROM otp_codes WHERE phone = ? AND created_at > ? ORDER BY created_at DESC')
		.bind(phone, now - HOUR_MS)
		.all<{ created_at: number }>();

	if (recent.results.length >= MAX_PER_HOUR) {
		error(429, 'rate_limited');
	}
	const latest = recent.results[0];
	if (latest && now - latest.created_at < COOLDOWN_MS) {
		const retryAfter = Math.ceil((COOLDOWN_MS - (now - latest.created_at)) / 1000);
		return json({ error: 'cooldown', retryAfter }, { status: 429 });
	}

	const code = generateOtp();
	const expiresAt = now + OTP_TTL_MS;
	const codeId = crypto.randomUUID();
	const logId = crypto.randomUUID();
	const ipHash = await hashIp(event.getClientAddress?.() ?? event.request.headers.get('cf-connecting-ip'));

	await db
		.prepare('INSERT INTO otp_codes (id, phone, code, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?)')
		.bind(codeId, phone, code, expiresAt, now)
		.run();

	const delivery = await sendWaOtp(env.WA_GATEWAY_URL, env.WA_GATEWAY_TOKEN, phone, code);
	const logStatus = delivery.ok ? 'sent' : 'failed';

	await db
		.prepare('INSERT INTO otp_logs (id, phone, code, status, provider_response, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(logId, phone, code, logStatus, delivery.response, ipHash, now)
		.run();

	const localPhone = phone.startsWith('62') ? `0${phone.slice(2)}` : phone;
	const existing = await db
		.prepare('SELECT 1 FROM users WHERE phone IN (?, ?, ?) OR email = ? LIMIT 1')
		.bind(phone, localPhone, `+${phone}`, `wa:${phone}`)
		.first();

	return json({ ok: true, sent: delivery.ok, registered: !!existing, expiresIn: Math.floor(OTP_TTL_MS / 1000) });
};
