import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireSession } from '#lib/server/db.js';
import { SESSION_COOKIE, cookieOptions, getEnv, seal, type Session } from '#lib/server/session.js';

export const PATCH: RequestHandler = async (event) => {
	const { session, db, user } = await requireSession(event, true);
	const body = (await event.request.json().catch(() => null)) as { name?: unknown } | null;
	const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
	if (!name) error(400, 'invalid_name');

	await db.prepare('UPDATE users SET name = ? WHERE email = ?').bind(name, user.email).run();

	const env = getEnv(event);
	const updatedSession: Session = { ...session, name };
	event.cookies.set(SESSION_COOKIE, await seal(env.SESSION_SECRET, updatedSession, 'session'), cookieOptions(event, 60 * 60 * 24 * 180));

	return json({
		user: {
			email: user.email,
			name,
			picture: user.picture ?? undefined,
			phone: user.phone ?? undefined,
			authProvider: (user.auth_provider ?? 'google') as 'google' | 'whatsapp',
			role: user.role,
			status: user.status
		}
	});
};
