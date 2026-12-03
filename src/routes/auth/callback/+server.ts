import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ensureUser, getDb, mergeUserAccount } from '#lib/server/db.js';
import { notifyNewPendingUser } from '#lib/server/wa.js';
import { OAUTH_COOKIE, SESSION_COOKIE, cookieOptions, decodeJwtPayload, requireAuthEnv, safeRedirectPath, seal, unseal, type Session } from '#lib/server/session.js';

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope: string };

export const GET: RequestHandler = async (event) => {
	const env = requireAuthEnv(event);
	const { url, cookies } = event;
	const pending = await unseal<{ state: string; verifier: string; next: string; mode?: 'login' | 'link'; linkFrom?: string }>(
		env.SESSION_SECRET,
		cookies.get(OAUTH_COOKIE),
		'oauth'
	);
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
	const googleEmail = claims!.email.toLowerCase();
	let linkedPhone: string | undefined;
	try {
		const db = await getDb(event);
		if (pending!.mode === 'link' && pending!.linkFrom && pending!.linkFrom.toLowerCase() !== googleEmail) {
			const fromEmail = pending!.linkFrom.toLowerCase();
			const [fromUser, targetUser] = await Promise.all([
				db.prepare('SELECT email, phone, status FROM users WHERE email = ?').bind(fromEmail).first<{ email: string; phone: string | null; status: string }>(),
				db.prepare('SELECT email, phone FROM users WHERE email = ?').bind(googleEmail).first<{ email: string; phone: string | null }>()
			]);
			if (targetUser) {
				if (fromUser?.phone && !targetUser.phone) {
					await db.prepare('UPDATE users SET phone = ? WHERE email = ?').bind(fromUser.phone, googleEmail).run();
					linkedPhone = fromUser.phone;
				} else {
					linkedPhone = targetUser.phone ?? undefined;
				}
				if (fromEmail.startsWith('wa:')) {
					await mergeUserAccount(db, fromEmail, googleEmail);
				}
			} else {
				const created = await ensureUser(
					db,
					env.SUPERADMIN_EMAIL,
					{ email: googleEmail, name: claims!.name, picture: claims!.picture, phone: fromUser?.phone ?? undefined, provider: 'google' },
					true
				);
				if (fromUser?.status === 'approved' && created.status === 'pending') {
					await db.prepare("UPDATE users SET status = 'approved', approved_at = COALESCE(approved_at, ?) WHERE email = ?").bind(Date.now(), googleEmail).run();
				}
				if (fromEmail.startsWith('wa:')) {
					await mergeUserAccount(db, fromEmail, googleEmail);
				}
				linkedPhone = fromUser?.phone ?? undefined;
			}
		} else {
			const wasNew = !(await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(googleEmail).first());
			const u = await ensureUser(db, env.SUPERADMIN_EMAIL, { email: googleEmail, name: claims!.name, picture: claims!.picture, provider: 'google' }, true);
			linkedPhone = u.phone ?? undefined;
			if (wasNew && u.status === 'pending') {
				const task = notifyNewPendingUser(db, env.WA_GATEWAY_URL, env.WA_GATEWAY_TOKEN, u, url.origin);
				if (event.platform?.ctx?.waitUntil) event.platform.ctx.waitUntil(task);
				else void task;
			}
		}
	} catch {
		// D1 might be unavailable in local dev without bindings; /api/token will still ensureUser when available
	}
	const session: Session = { rt: tok.refresh_token!, email: googleEmail, name: claims!.name, picture: claims!.picture, phone: linkedPhone, provider: 'google' };
	cookies.set(SESSION_COOKIE, await seal(env.SESSION_SECRET, session, 'session'), cookieOptions(event, 60 * 60 * 24 * 180));
	redirect(302, safeRedirectPath(pending!.next, url.origin));
};
