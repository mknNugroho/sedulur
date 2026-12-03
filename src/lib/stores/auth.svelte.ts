import { setAuthor } from '#lib/db/ops.js';

export type UserRole = 'superadmin' | 'user';
export type UserStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type User = {
	email: string;
	name?: string;
	picture?: string;
	phone?: string;
	authProvider?: 'google' | 'whatsapp';
	role?: UserRole;
	status?: UserStatus;
};
export type AppConfig = { authConfigured: boolean; waAuthConfigured?: boolean; clientId: string | null; appId: string | null; apiKey: string | null };

const USER_KEY = 'sedulur.user';

export class AuthError extends Error {}

class AuthStore {
	user = $state<User | null>(null);
	status = $state<'loading' | 'signed-out' | 'signed-in'>('loading');
	online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
	config = $state<AppConfig>({ authConfigured: false, waAuthConfigured: false, clientId: null, appId: null, apiKey: null });
	waDialogOpen = $state(false);

	get isSuperadmin(): boolean {
		return this.user?.role === 'superadmin';
	}

	get isApproved(): boolean {
		return this.user?.role === 'superadmin' || this.user?.status === 'approved';
	}

	get isPending(): boolean {
		return this.user?.status === 'pending';
	}

	get isBlocked(): boolean {
		return this.user?.status === 'rejected' || this.user?.status === 'suspended';
	}

	private token: { value: string; exp: number } | null = null;
	private pending: Promise<string> | null = null;

	async init() {
		if (typeof window === 'undefined') return;
		window.addEventListener('online', () => (this.online = true));
		window.addEventListener('offline', () => (this.online = false));
		const cached = localStorage.getItem(USER_KEY);
		if (cached) {
			this.setUser(JSON.parse(cached) as User);
			this.status = 'signed-in';
		}
		try {
			const res = await fetch('/api/config');
			if (res.ok) this.config = await res.json();
		} catch {
			// offline: keep cached user
		}
		if (!this.config.authConfigured && !this.config.waAuthConfigured && !cached) {
			this.status = 'signed-out';
			return;
		}
		try {
			await this.getAccessToken(true);
		} catch (e) {
			if (e instanceof AuthError) this.signOutLocal();
			else if (!cached) this.status = 'signed-out';
		}
	}

	private setUser(u: User | null) {
		this.user = u;
		setAuthor(u?.email);
	}

	async getAccessToken(force = false): Promise<string> {
		if (!force && this.token && this.token.exp > Date.now() + 60_000) return this.token.value;
		this.pending ??= (async () => {
			try {
				const res = await fetch('/api/token', { method: 'POST' });
				if (res.status === 401) throw new AuthError('unauthenticated');
				if (!res.ok) throw new Error(`token ${res.status}`);
				const body = (await res.json()) as { accessToken: string; expiresIn: number; user: User };
				this.token = { value: body.accessToken, exp: Date.now() + body.expiresIn * 1000 };
				this.setUser(body.user);
				localStorage.setItem(USER_KEY, JSON.stringify(body.user));
				this.status = 'signed-in';
				return body.accessToken;
			} finally {
				this.pending = null;
			}
		})();
		return this.pending;
	}

	invalidateToken() {
		this.token = null;
	}

	login(next = location.pathname, mode: 'login' | 'link' = 'login') {
		const q = new URLSearchParams({ next });
		if (mode === 'link') q.set('mode', 'link');
		location.href = `/auth/login?${q}`;
	}

	completeSession(user: User, token = 'wa-session', expiresIn = 3600) {
		this.token = { value: token, exp: Date.now() + expiresIn * 1000 };
		this.setUser(user);
		localStorage.setItem(USER_KEY, JSON.stringify(user));
		this.status = 'signed-in';
	}

	private signOutLocal() {
		this.token = null;
		this.setUser(null);
		localStorage.removeItem(USER_KEY);
		this.status = 'signed-out';
	}

	async logout() {
		await fetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
		this.signOutLocal();
	}
}

export const auth = new AuthStore();
