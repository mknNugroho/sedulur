import { error, type RequestEvent } from '@sveltejs/kit';
import { getEnv, isSameOriginRequest, readSession, type Session } from './session.js';
import type { TreeRole } from '#lib/model/types.js';

const SCHEMA_STATEMENTS = [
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
	`CREATE INDEX IF NOT EXISTS idx_suggestions_tree_created ON suggestions (tree_id, created_at DESC)`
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

export async function requireAuth(event: RequestEvent, checkCsrf = false): Promise<{ session: Session; db: D1Database }> {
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
	return { session, db };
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
