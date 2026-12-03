import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { OAUTH_COOKIE, SCOPES, cookieOptions, pkceChallenge, randomString, readSession, requireAuthEnv, safeRedirectPath, seal } from '#lib/server/session.js';

export const GET: RequestHandler = async (event) => {
	const env = requireAuthEnv(event);
	const state = randomString(16);
	const verifier = randomString(48);
	const safeNext = safeRedirectPath(event.url.searchParams.get('next'), event.url.origin);
	const mode = event.url.searchParams.get('mode') === 'link' ? 'link' : 'login';
	const existing = mode === 'link' ? await readSession(event, env.SESSION_SECRET) : null;
	event.cookies.set(
		OAUTH_COOKIE,
		await seal(env.SESSION_SECRET, { state, verifier, next: safeNext, mode, linkFrom: existing?.email }, 'oauth'),
		cookieOptions(event, 600)
	);

	const params = new URLSearchParams({
		client_id: env.GOOGLE_CLIENT_ID,
		redirect_uri: `${event.url.origin}/auth/callback`,
		response_type: 'code',
		scope: SCOPES.join(' '),
		access_type: 'offline',
		prompt: 'consent',
		include_granted_scopes: 'true',
		state,
		code_challenge: await pkceChallenge(verifier),
		code_challenge_method: 'S256'
	});
	const hint = event.url.searchParams.get('login_hint');
	if (hint) params.set('login_hint', hint);
	redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params}`, { external: ['https://accounts.google.com'] });
};
