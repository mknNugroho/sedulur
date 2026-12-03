import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearSession, getEnv, isSameOriginRequest, readSession } from '#lib/server/session.js';

export const POST: RequestHandler = async (event) => {
	if (!isSameOriginRequest(event)) return json({ error: 'forbidden' }, { status: 403 });
	const env = getEnv(event);
	if (env.SESSION_SECRET) {
		const s = await readSession(event, env.SESSION_SECRET);
		if (s?.rt) {
			await fetch('https://oauth2.googleapis.com/revoke', {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({ token: s.rt })
			}).catch(() => undefined);
		}
	}
	clearSession(event.cookies);
	return json({ ok: true });
};
