import { error, type RequestEvent } from '@sveltejs/kit';
import { getEnv, isSameOriginRequest, readSession, type Session } from './session.js';
import type { TreeRole } from '#lib/model/types.js';

const SCHEMA_STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS users (
		email TEXT PRIMARY KEY,
		name TEXT,
		picture TEXT,
		phone TEXT,
		auth_provider TEXT DEFAULT 'google',
		role TEXT NOT NULL CHECK (role IN ('superadmin', 'user')),
		status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
		note TEXT,
		created_at INTEGER NOT NULL,
		approved_at INTEGER,
		approved_by TEXT,
		last_login_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_users_status ON users (status, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS otp_codes (
		id TEXT PRIMARY KEY,
		phone TEXT NOT NULL,
		code TEXT NOT NULL,
		expires_at INTEGER NOT NULL,
		attempts INTEGER NOT NULL DEFAULT 0,
		used_at INTEGER,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_created ON otp_codes (phone, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS otp_logs (
		id TEXT PRIMARY KEY,
		phone TEXT NOT NULL,
		code TEXT NOT NULL,
		status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'verified', 'expired')),
		provider_response TEXT,
		ip_hash TEXT,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_otp_logs_created ON otp_logs (created_at DESC)`,
	`CREATE INDEX IF NOT EXISTS idx_otp_logs_phone ON otp_logs (phone, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS trees (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		home_person_id TEXT,
		owner_email TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS tree_members (
		tree_id TEXT NOT NULL,
		email TEXT NOT NULL,
		role TEXT NOT NULL CHECK (role IN ('owner', 'writer', 'reader')),
		claimed_person_id TEXT,
		invited_by TEXT,
		created_at INTEGER NOT NULL,
		PRIMARY KEY (tree_id, email)
	)`,
	`CREATE INDEX IF NOT EXISTS idx_tree_members_email ON tree_members (email)`,
	`CREATE TABLE IF NOT EXISTS ops (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		tree_id TEXT NOT NULL,
		op_id TEXT NOT NULL,
		k TEXT NOT NULL,
		e TEXT NOT NULL,
		p TEXT NOT NULL,
		h TEXT NOT NULL,
		a TEXT,
		created_at INTEGER NOT NULL,
		UNIQUE (tree_id, op_id)
	)`,
	`CREATE INDEX IF NOT EXISTS idx_ops_tree_seq ON ops (tree_id, seq)`,
	`CREATE TABLE IF NOT EXISTS suggestions (
		id TEXT PRIMARY KEY,
		tree_id TEXT NOT NULL,
		author TEXT NOT NULL,
		author_name TEXT,
		message TEXT,
		ops TEXT NOT NULL,
		status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
		reviewed_by TEXT,
		reviewed_at INTEGER,
		reason TEXT,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_suggestions_tree_created ON suggestions (tree_id, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS tree_invite_codes (
		code TEXT PRIMARY KEY,
		tree_id TEXT NOT NULL,
		role TEXT NOT NULL CHECK (role IN ('writer', 'reader')),
		max_uses INTEGER,
		used_count INTEGER NOT NULL DEFAULT 0,
		expires_at INTEGER,
		created_by TEXT NOT NULL,
		revoked_at INTEGER,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_tree_invite_codes_tree ON tree_invite_codes (tree_id, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS public_shares (
		token TEXT PRIMARY KEY,
		tree_id TEXT NOT NULL,
		access_code TEXT,
		hide_private INTEGER NOT NULL DEFAULT 1,
		hide_living INTEGER NOT NULL DEFAULT 1,
		allow_suggestions INTEGER NOT NULL DEFAULT 1,
		expires_at INTEGER,
		view_count INTEGER NOT NULL DEFAULT 0,
		created_by TEXT NOT NULL,
		revoked_at INTEGER,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_public_shares_tree ON public_shares (tree_id, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS app_settings (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	)`
];

let schemaReady: Promise<void> | null = null;

export async function getDb(event: RequestEvent): Promise<D1Database> {
	let db = event.platform?.env?.DB;
	if (!db) {
		try {
			const cf = (await import('cloudflare:workers')) as { env?: { DB?: D1Database } };
			db = cf.env?.DB;
		} catch {
			// not running inside cloudflare workers runtime
		}
	}
	if (!db) {
		const keys = Object.keys((event.platform?.env ?? {}) as Record<string, unknown>);
		error(503, `Database D1 (binding: DB) belum dikonfigurasi di Cloudflare. Keys: [${keys.join(', ')}]`);
	}
	schemaReady ??= (async () => {
		await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
		// Safe incremental migrations for existing Fase 1 databases
		for (const sql of [
			'ALTER TABLE users ADD COLUMN phone TEXT',
			"ALTER TABLE users ADD COLUMN auth_provider TEXT DEFAULT 'google'",
			'CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone)',
			'ALTER TABLE tree_members ADD COLUMN claimed_person_id TEXT',
			'ALTER TABLE public_shares ADD COLUMN hide_living INTEGER NOT NULL DEFAULT 1',
			'ALTER TABLE public_shares ADD COLUMN allow_suggestions INTEGER NOT NULL DEFAULT 1'
		]) {
			await db.prepare(sql).run().catch(() => undefined);
		}
	})().catch((e) => {
		schemaReady = null;
		throw e;
	});
	await schemaReady;
	return db;
}

export async function getMediaBucket(event: RequestEvent): Promise<R2Bucket | null> {
	if (event.platform?.env?.MEDIA) return event.platform.env.MEDIA;
	try {
		const cf = (await import('cloudflare:workers')) as { env?: { MEDIA?: R2Bucket } };
		return cf.env?.MEDIA ?? null;
	} catch {
		return null;
	}
}

export type UserRole = 'superadmin' | 'user';
export type UserStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type UserRow = {
	email: string;
	name: string | null;
	picture: string | null;
	phone: string | null;
	auth_provider: string | null;
	role: UserRole;
	status: UserStatus;
	note: string | null;
	created_at: number;
	approved_at: number | null;
	approved_by: string | null;
	last_login_at: number;
};

export async function ensureUser(
	db: D1Database,
	superadminEmail: string | undefined,
	session: Pick<Session, 'email' | 'name' | 'picture' | 'phone' | 'provider'>,
	touchLogin = false
): Promise<UserRow> {
	const email = session.email.toLowerCase();
	const configuredAdmin = superadminEmail?.trim().toLowerCase() || '';
	const isConfiguredAdmin = !!configuredAdmin && email === configuredAdmin;
	const now = Date.now();
	const provider = session.provider ?? 'google';

	const existing = await db
		.prepare(
			'SELECT email, name, picture, phone, auth_provider, role, status, note, created_at, approved_at, approved_by, last_login_at FROM users WHERE email = ?'
		)
		.bind(email)
		.first<UserRow>();

	if (!existing) {
		let isAdmin = isConfiguredAdmin;
		if (!isAdmin && !configuredAdmin) {
			const hasAdmin = await db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' LIMIT 1").first();
			if (!hasAdmin) isAdmin = true;
		}
		const role: UserRole = isAdmin ? 'superadmin' : 'user';
		const status: UserStatus = isAdmin ? 'approved' : 'pending';
		const approvedAt = isAdmin ? now : null;
		const row: UserRow = {
			email,
			name: session.name ?? null,
			picture: session.picture ?? null,
			phone: session.phone ?? null,
			auth_provider: provider,
			role,
			status,
			note: null,
			created_at: now,
			approved_at: approvedAt,
			approved_by: isAdmin ? email : null,
			last_login_at: now
		};
		await db
			.prepare(
				`INSERT INTO users (email, name, picture, phone, auth_provider, role, status, note, created_at, approved_at, approved_by, last_login_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(
				row.email,
				row.name,
				row.picture,
				row.phone,
				row.auth_provider,
				row.role,
				row.status,
				row.note,
				row.created_at,
				row.approved_at,
				row.approved_by,
				row.last_login_at
			)
			.run();
		return row;
	}

	if (isConfiguredAdmin && (existing.role !== 'superadmin' || existing.status !== 'approved')) {
		await db
			.prepare("UPDATE users SET role = 'superadmin', status = 'approved', approved_at = COALESCE(approved_at, ?), last_login_at = ? WHERE email = ?")
			.bind(now, now, email)
			.run();
		return { ...existing, role: 'superadmin', status: 'approved', approved_at: existing.approved_at ?? now, last_login_at: now };
	}

	if (
		touchLogin &&
		(now - existing.last_login_at > 5 * 60_000 ||
			existing.name !== (session.name ?? existing.name) ||
			existing.picture !== (session.picture ?? existing.picture) ||
			(session.phone && existing.phone !== session.phone))
	) {
		const name = session.name ?? existing.name;
		const picture = session.picture ?? existing.picture;
		const phone = session.phone ?? existing.phone;
		await db.prepare('UPDATE users SET name = ?, picture = ?, phone = ?, last_login_at = ? WHERE email = ?').bind(name, picture, phone, now, email).run();
		return { ...existing, name, picture, phone, last_login_at: now };
	}

	return existing;
}

export async function requireSession(event: RequestEvent, checkCsrf = false): Promise<{ session: Session; db: D1Database; user: UserRow }> {
	if (checkCsrf && !isSameOriginRequest(event)) {
		error(403, 'forbidden');
	}
	const env = getEnv(event);
	if (!env.SESSION_SECRET) {
		error(503, 'SESSION_SECRET belum dikonfigurasi.');
	}
	const session = await readSession(event, env.SESSION_SECRET);
	if (!session) {
		throw error(401, 'unauthenticated');
	}
	const db = await getDb(event);
	const user = await ensureUser(db, env.SUPERADMIN_EMAIL, session);
	return { session, db, user };
}

export async function mergeUserAccount(db: D1Database, fromEmail: string, toEmail: string): Promise<void> {
	const from = fromEmail.toLowerCase();
	const to = toEmail.toLowerCase();
	if (from === to) return;
	await db.batch([
		db.prepare('INSERT OR IGNORE INTO tree_members (tree_id, email, role, invited_by, created_at) SELECT tree_id, ?, role, invited_by, created_at FROM tree_members WHERE email = ?').bind(to, from),
		db.prepare('DELETE FROM tree_members WHERE email = ?').bind(from),
		db.prepare('UPDATE trees SET owner_email = ? WHERE owner_email = ?').bind(to, from),
		db.prepare('UPDATE suggestions SET author = ? WHERE author = ?').bind(to, from),
		db.prepare('DELETE FROM users WHERE email = ?').bind(from)
	]);
}

export async function requireAuth(event: RequestEvent, checkCsrf = false): Promise<{ session: Session; db: D1Database; user: UserRow }> {
	const res = await requireSession(event, checkCsrf);
	if (res.user.status !== 'approved') {
		error(403, 'account_not_approved');
	}
	return res;
}

export async function getAppSettings(db: D1Database, keys: string[]): Promise<Record<string, string>> {
	if (!keys.length) return {};
	const placeholders = keys.map(() => '?').join(',');
	const { results } = await db
		.prepare(`SELECT key, value FROM app_settings WHERE key IN (${placeholders})`)
		.bind(...keys)
		.all<{ key: string; value: string }>();
	return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

export async function setAppSettings(db: D1Database, patch: Record<string, string>): Promise<void> {
	const now = Date.now();
	const stmts = Object.entries(patch).map(([k, v]) =>
		db
			.prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
			.bind(k, v, now)
	);
	if (stmts.length) await db.batch(stmts);
}

export async function requireSuperadmin(event: RequestEvent, checkCsrf = false): Promise<{ session: Session; db: D1Database; user: UserRow }> {
	const res = await requireAuth(event, checkCsrf);
	if (res.user.role !== 'superadmin') {
		error(403, 'forbidden');
	}
	return res;
}

export type MemberRole = Exclude<TreeRole, 'local'>;

export async function getMemberRole(db: D1Database, treeId: string, email: string): Promise<MemberRole | null> {
	const row = await db
		.prepare('SELECT role FROM tree_members WHERE tree_id = ? AND email = ?')
		.bind(treeId, email.toLowerCase())
		.first<{ role: MemberRole }>();
	return row?.role ?? null;
}

export async function requireRole(
	db: D1Database,
	treeId: string,
	email: string,
	allowed: MemberRole[]
): Promise<MemberRole> {
	const role = await getMemberRole(db, treeId, email);
	if (!role || !allowed.includes(role)) {
		error(403, 'forbidden');
	}
	return role;
}
