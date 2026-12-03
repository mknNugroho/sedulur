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

export async function sendWaOtp(
	gatewayUrl: string | undefined,
	gatewayToken: string | undefined,
	phone: string,
	code: string
): Promise<{ ok: boolean; response: string }> {
	const url = gatewayUrl?.trim();
	if (!url) {
		return { ok: false, response: 'WA_GATEWAY_URL belum dikonfigurasi' };
	}
	const message = `Kode login Sedulur Anda: *${code}*\nBerlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`;
	const headers: Record<string, string> = { 'content-type': 'application/json' };
	if (gatewayToken?.trim()) {
		headers['authorization'] = gatewayToken.trim();
	}
	try {
		const res = await fetch(url, {
			method: 'POST',
			headers,
			body: JSON.stringify({
				phone,
				target: phone,
				number: phone,
				to: phone,
				message,
				text: message
			}),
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
