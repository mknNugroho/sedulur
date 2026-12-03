CREATE TABLE IF NOT EXISTS users (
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
);

CREATE INDEX IF NOT EXISTS idx_users_status ON users (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);

CREATE TABLE IF NOT EXISTS otp_codes (
	id TEXT PRIMARY KEY,
	phone TEXT NOT NULL,
	code TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	used_at INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_created ON otp_codes (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS otp_logs (
	id TEXT PRIMARY KEY,
	phone TEXT NOT NULL,
	code TEXT NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'verified', 'expired')),
	provider_response TEXT,
	ip_hash TEXT,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_otp_logs_created ON otp_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_logs_phone ON otp_logs (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS trees (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	home_person_id TEXT,
	owner_email TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tree_members (
	tree_id TEXT NOT NULL,
	email TEXT NOT NULL,
	role TEXT NOT NULL CHECK (role IN ('owner', 'writer', 'reader')),
	claimed_person_id TEXT,
	invited_by TEXT,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (tree_id, email)
);

CREATE INDEX IF NOT EXISTS idx_tree_members_email ON tree_members (email);

CREATE TABLE IF NOT EXISTS ops (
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
);

CREATE INDEX IF NOT EXISTS idx_ops_tree_seq ON ops (tree_id, seq);

CREATE TABLE IF NOT EXISTS suggestions (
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
);

CREATE INDEX IF NOT EXISTS idx_suggestions_tree_created ON suggestions (tree_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tree_invite_codes (
	code TEXT PRIMARY KEY,
	tree_id TEXT NOT NULL,
	role TEXT NOT NULL CHECK (role IN ('writer', 'reader')),
	max_uses INTEGER,
	used_count INTEGER NOT NULL DEFAULT 0,
	expires_at INTEGER,
	created_by TEXT NOT NULL,
	revoked_at INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tree_invite_codes_tree ON tree_invite_codes (tree_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public_shares (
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
);

CREATE INDEX IF NOT EXISTS idx_public_shares_tree ON public_shares (tree_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
