import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ensureUser, getDb } from '#lib/server/db.js';
import { OAUTH_COOKIE, SESSION_COOKIE, cookieOptions, decodeJwtPayload, requireAuthEnv, safeRedirectPath, seal, unseal, type Session } from '#lib/server/session.js';

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope: string };

export const GET: RequestHandler = async (event) => {
	const env = requireAuthEnv(event);
	const { url, cookies } = event;
	const pending = await unseal<{ state: string; verifier: string; next: string }>(env.SESSION_SECRET, cookies.get(OAUTH_COOKIE), 'oauth');
	cookies.delete(OAUTH_COOKIE, { path: '/' });

	const fail = (reason: string) => redirect(302, `/?auth_error=${encodeURIComponent(reason)}`);
	if (url.searchParams.get('error')) fail(url.searchParams.get('error')!);
	const code = url.searchParams.get('code');
	if (!pending || !code || url.searchParams.get('state') !== pending.state) fail('state');

	const res = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			code: code!,
			client_id: env.GOOGLE_CLIENT_ID,
			client_secret: env.GOOGLE_CLIENT_SECRET,
			redirect_uri: `${url.origin}/auth/callback`,
			grant_type: 'authorization_code',
			code_verifier: pending!.verifier
		})
	});
	if (!res.ok) fail('token_exchange');
	const tok = (await res.json()) as TokenResponse;
	if (!tok.refresh_token) fail('no_refresh_token');

	const claims = tok.id_token ? decodeJwtPayload<{ email: string; aud?: string; name?: string; picture?: string }>(tok.id_token) : null;
	if (!claims?.email || (claims.aud && claims.aud !== env.GOOGLE_CLIENT_ID)) fail('no_email');
	const session: Session = { rt: tok.refresh_token!, email: claims!.email, name: claims!.name, picture: claims!.picture };
	try {
		const db = await getDb(event);
		await ensureUser(db, env.SUPERADMIN_EMAIL, session, true);
	} catch {
		// D1 might be unavailable in local dev without bindings; /api/token will still ensureUser when available
	}
	cookies.set(SESSION_COOKIE, await seal(env.SESSION_SECRET, session, 'session'), cookieOptions(event, 60 * 60 * 24 * 180));
	redirect(302, safeRedirectPath(pending!.next, url.origin));
};
