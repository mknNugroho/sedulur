import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearSession, getEnv, readSession } from '#lib/server/session.js';

export const POST: RequestHandler = async (event) => {
	const env = getEnv(event);
	if (!env.SESSION_SECRET || !env.GOOGLE_CLIENT_ID) return json({ error: 'not_configured' }, { status: 503 });
	const origin = event.request.headers.get('origin');
	if (origin && origin !== event.url.origin) return json({ error: 'forbidden' }, { status: 403 });

	const s = await readSession(event, env.SESSION_SECRET);
	if (!s) return json({ error: 'unauthenticated' }, { status: 401 });

	const res = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: env.GOOGLE_CLIENT_ID,
			client_secret: env.GOOGLE_CLIENT_SECRET,
			refresh_token: s.rt,
			grant_type: 'refresh_token'
		})
	});
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		if (body.error === 'invalid_grant') {
			clearSession(event.cookies);
			return json({ error: 'unauthenticated' }, { status: 401 });
		}
		return json({ error: 'refresh_failed' }, { status: 502 });
	}
	const tok = (await res.json()) as { access_token: string; expires_in: number };
	return json(
		{ accessToken: tok.access_token, expiresIn: tok.expires_in, user: { email: s.email, name: s.name, picture: s.picture } },
		{ headers: { 'cache-control': 'no-store' } }
	);
};
