import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { error } from '@sveltejs/kit';

export const SESSION_COOKIE = 'sd_session';
export const OAUTH_COOKIE = 'sd_oauth';

export const SCOPES = ['openid', 'email', 'profile'];

export type Session = { rt?: string; email: string; name?: string; picture?: string; phone?: string; provider?: 'google' | 'wa' };

type Env = {
	GOOGLE_CLIENT_ID: string;
	GOOGLE_CLIENT_SECRET: string;
	SESSION_SECRET: string;
	SUPERADMIN_EMAIL?: string;
	WA_GATEWAY_URL?: string;
	WA_GATEWAY_TOKEN?: string;
	GOOGLE_APP_ID?: string;
	GOOGLE_API_KEY?: string;
};

export function getEnv(event: RequestEvent): Env {
	const e = (event.platform?.env ?? {}) as Partial<Env>;
	const p = typeof process !== 'undefined' ? (process.env as Partial<Env>) : {};
	const env = {
		GOOGLE_CLIENT_ID: e.GOOGLE_CLIENT_ID ?? p.GOOGLE_CLIENT_ID ?? '',
		GOOGLE_CLIENT_SECRET: e.GOOGLE_CLIENT_SECRET ?? p.GOOGLE_CLIENT_SECRET ?? '',
		SESSION_SECRET: e.SESSION_SECRET ?? p.SESSION_SECRET ?? '',
		SUPERADMIN_EMAIL: e.SUPERADMIN_EMAIL ?? p.SUPERADMIN_EMAIL,
		WA_GATEWAY_URL: e.WA_GATEWAY_URL ?? p.WA_GATEWAY_URL,
		WA_GATEWAY_TOKEN: e.WA_GATEWAY_TOKEN ?? p.WA_GATEWAY_TOKEN,
		GOOGLE_APP_ID: e.GOOGLE_APP_ID ?? p.GOOGLE_APP_ID,
		GOOGLE_API_KEY: e.GOOGLE_API_KEY ?? p.GOOGLE_API_KEY
	};
	return env;
}

export function requireAuthEnv(event: RequestEvent): Env {
	const env = getEnv(event);
	if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || env.SESSION_SECRET.length < 16) {
		error(503, 'Google OAuth belum dikonfigurasi (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET).');
	}
	return env;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

async function key(secret: string): Promise<CryptoKey> {
	const hash = await crypto.subtle.digest('SHA-256', enc.encode(secret));
	return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(secret: string, value: unknown, purpose = 'session'): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv, additionalData: enc.encode(purpose) },
			await key(secret),
			enc.encode(JSON.stringify(value))
		)
	);
	return `${b64url(iv)}.${b64url(ct)}`;
}

export async function unseal<T>(secret: string, token: string | undefined, purpose = 'session'): Promise<T | null> {
	if (!token) return null;
	const [iv, ct] = token.split('.');
	if (!iv || !ct) return null;
	try {
		const pt = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: fromB64url(iv), additionalData: enc.encode(purpose) },
			await key(secret),
			fromB64url(ct)
		);
		return JSON.parse(dec.decode(pt)) as T;
	} catch {
		return null;
	}
}

export function isSameOriginRequest(event: RequestEvent): boolean {
	const origin = event.request.headers.get('origin');
	if (origin) return origin === event.url.origin;
	return event.request.headers.get('sec-fetch-site') === 'same-origin';
}

export function safeRedirectPath(next: string | null, origin: string): string {
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
	try {
		const parsed = new URL(next, origin);
		return parsed.origin === origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '/';
	} catch {
		return '/';
	}
}

export function randomString(bytes = 32): string {
	return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function pkceChallenge(verifier: string): Promise<string> {
	return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}

export function cookieOptions(event: RequestEvent, maxAge: number) {
	return {
		path: '/',
		httpOnly: true,
		secure: event.url.protocol === 'https:',
		sameSite: 'lax' as const,
		maxAge
	};
}

export async function readSession(event: RequestEvent, secret: string): Promise<Session | null> {
	return unseal<Session>(secret, event.cookies.get(SESSION_COOKIE));
}

export function clearSession(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function decodeJwtPayload<T>(jwt: string): T | null {
	try {
		return JSON.parse(dec.decode(fromB64url(jwt.split('.')[1]))) as T;
	} catch {
		return null;
	}
}
