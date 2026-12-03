import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { OAUTH_COOKIE, SCOPES, cookieOptions, pkceChallenge, randomString, requireAuthEnv, seal } from '#lib/server/session.js';

export const GET: RequestHandler = async (event) => {
	const env = requireAuthEnv(event);
	const state = randomString(16);
	const verifier = randomString(48);
	const next = event.url.searchParams.get('next');
	const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
	event.cookies.set(OAUTH_COOKIE, await seal(env.SESSION_SECRET, { state, verifier, next: safeNext }), cookieOptions(event, 600));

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
