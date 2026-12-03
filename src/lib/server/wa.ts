import { getAppSettings } from './db.js';

export function normalizePhone(raw: string): string | null {
	let digits = raw.replace(/[^\d]/g, '');
	if (!digits) return null;
	if (digits.startsWith('0')) {
		digits = `62${digits.slice(1)}`;
	} else if (digits.startsWith('8')) {
		digits = `62${digits}`;
	}
	if (digits.length < 10 || digits.length > 15) return null;
	return digits;
}

export function generateOtp(): string {
	const buf = new Uint32Array(1);
	crypto.getRandomValues(buf);
	return String(100000 + (buf[0] % 900000));
}

export async function hashIp(ip: string | null): Promise<string | null> {
	if (!ip) return null;
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
	const hex = Array.from(new Uint8Array(digest))
		.slice(0, 8)
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	return hex;
}

export async function sendWaMessage(
	gatewayUrl: string | undefined,
	gatewayToken: string | undefined,
	phone: string,
	message: string
): Promise<{ ok: boolean; response: string }> {
	const rawUrl = gatewayUrl?.trim();
	if (!rawUrl) {
		return { ok: false, response: 'WA_GATEWAY_URL belum dikonfigurasi' };
	}
	const endpoint = rawUrl.replace(/\/+$/, '').endsWith('/send-message') ? rawUrl.replace(/\/+$/, '') : `${rawUrl.replace(/\/+$/, '')}/send-message`;
	const payload: Record<string, string> = {
		number: phone,
		message
	};
	if (gatewayToken?.trim()) {
		payload.apiKey = gatewayToken.trim();
	}
	try {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(10_000)
		});
		const text = await res.text().catch(() => '');
		const summary = text.replace(/\s+/g, ' ').trim().slice(0, 300) || `HTTP ${res.status}`;
		return { ok: res.ok, response: summary };
	} catch (err) {
		const msg = err instanceof Error ? err.message : 'network_error';
		return { ok: false, response: msg.slice(0, 300) };
	}
}

export async function sendWaOtp(
	gatewayUrl: string | undefined,
	gatewayToken: string | undefined,
	phone: string,
	code: string
): Promise<{ ok: boolean; response: string }> {
	const message = `Kode login Sedulur Anda: *${code}*\nBerlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`;
	return sendWaMessage(gatewayUrl, gatewayToken, phone, message);
}

export async function getSuperadminPhone(db: D1Database): Promise<string | null> {
	const settings = await getAppSettings(db, ['wa_notify_admin_phone']);
	const override = settings.wa_notify_admin_phone ? normalizePhone(settings.wa_notify_admin_phone) : null;
	if (override) return override;
	const row = await db.prepare("SELECT phone FROM users WHERE role = 'superadmin' AND phone IS NOT NULL LIMIT 1").first<{ phone: string }>();
	return row?.phone ?? null;
}

export async function notifyNewPendingUser(
	db: D1Database,
	gatewayUrl: string | undefined,
	gatewayToken: string | undefined,
	user: { email: string; name?: string | null; phone?: string | null },
	origin: string
): Promise<void> {
	const settings = await getAppSettings(db, ['wa_notify_new_user']);
	if (settings.wa_notify_new_user !== '1') return;
	const adminPhone = await getSuperadminPhone(db);
	if (!adminPhone) return;
	const identity = user.phone ?? user.email;
	const nameLine = user.name && user.name !== identity ? `Nama: ${user.name}\n` : '';
	const msg = `*Pendaftar Baru Sedulur*\n${nameLine}Akun: ${identity}\n\nTinjau & setujui di:\n${origin}/admin`;
	await sendWaMessage(gatewayUrl, gatewayToken, adminPhone, msg).catch(() => undefined);
}

export async function notifyNewSuggestion(
	db: D1Database,
	gatewayUrl: string | undefined,
	gatewayToken: string | undefined,
	treeId: string,
	authorLabel: string,
	note: string | null,
	origin: string
): Promise<void> {
	const settings = await getAppSettings(db, ['wa_notify_new_suggestion']);
	if (settings.wa_notify_new_suggestion !== '1') return;
	const [tree, editors] = await Promise.all([
		db.prepare('SELECT name FROM trees WHERE id = ?').bind(treeId).first<{ name: string }>(),
		db
			.prepare(
				`SELECT DISTINCT u.phone
				 FROM tree_members m
				 JOIN users u ON u.email = m.email
				 WHERE m.tree_id = ? AND m.role IN ('owner', 'writer') AND u.phone IS NOT NULL
				 LIMIT 5`
			)
			.bind(treeId)
			.all<{ phone: string }>()
	]);
	if (!editors.results.length) return;
	const treeName = tree?.name ?? 'Silsilah';
	const noteLine = note ? `\nCatatan: "${note}"` : '';
	const msg = `*Usulan Perubahan Baru*\nSilsilah: ${treeName}\nDari: ${authorLabel}${noteLine}\n\nTinjau di:\n${origin}/t/${treeId}/suggestions`;
	await Promise.all(editors.results.map((e) => sendWaMessage(gatewayUrl, gatewayToken, e.phone, msg).catch(() => undefined)));
}
