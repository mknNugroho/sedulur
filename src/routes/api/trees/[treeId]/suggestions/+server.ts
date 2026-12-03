import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';
import { getEnv } from '#lib/server/session.js';
import { notifyNewSuggestion } from '#lib/server/wa.js';
import { isSafeKey, isValidOp } from '#lib/db/ops.js';
import type { Op, Patch } from '#lib/db/db.js';

function sanitizeOps(raw: unknown): Op[] {
	if (!Array.isArray(raw)) return [];
	return raw.filter(isValidOp).map((op) => {
		const clean: Patch = {};
		for (const [k, v] of Object.entries(op.p)) if (isSafeKey(k)) clean[k] = v;
		return { ...op, p: clean };
	});
}

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	const role = await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const stmt =
		role === 'reader'
			? db
					.prepare(
						'SELECT id, author, author_name, message, ops, status, reviewed_by, reviewed_at, reason, created_at FROM suggestions WHERE tree_id = ? AND author = ? ORDER BY created_at DESC LIMIT 200'
					)
					.bind(treeId, session.email.toLowerCase())
			: db
					.prepare(
						'SELECT id, author, author_name, message, ops, status, reviewed_by, reviewed_at, reason, created_at FROM suggestions WHERE tree_id = ? ORDER BY created_at DESC LIMIT 200'
					)
					.bind(treeId);

	const { results } = await stmt.all<{
		id: string;
		author: string;
		author_name: string | null;
		message: string | null;
		ops: string;
		status: 'pending' | 'approved' | 'rejected';
		reviewed_by: string | null;
		reviewed_at: number | null;
		reason: string | null;
		created_at: number;
	}>();

	const suggestions = results.map((r) => {
		let ops: Op[] = [];
		try {
			ops = sanitizeOps(JSON.parse(r.ops));
		} catch {
			ops = [];
		}
		return {
			id: r.id,
			author: r.author,
			authorName: r.author_name ?? undefined,
			createdAt: r.created_at,
			message: r.message ?? undefined,
			ops,
			status: r.status,
			reviewedBy: r.reviewed_by ?? undefined,
			reviewedAt: r.reviewed_at ?? undefined,
			reason: r.reason ?? undefined
		};
	});

	return json({ suggestions });
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const body = (await event.request.json().catch(() => null)) as {
		id?: unknown;
		message?: unknown;
		ops?: unknown;
		createdAt?: unknown;
	} | null;

	const id = typeof body?.id === 'string' && body.id.trim() ? body.id.trim() : '';
	const ops = sanitizeOps(body?.ops);
	if (!id || id.length > 64 || !ops.length) error(400, 'invalid_suggestion');

	const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 500) : null;
	const createdAt = typeof body?.createdAt === 'number' && Number.isFinite(body.createdAt) ? body.createdAt : Date.now();
	const author = session.email.toLowerCase();

	await db
		.prepare(
			`INSERT OR IGNORE INTO suggestions (id, tree_id, author, author_name, message, ops, status, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
		)
		.bind(id, treeId, author, session.name ?? null, message, JSON.stringify(ops), createdAt)
		.run();

	const env = getEnv(event);
	const task = notifyNewSuggestion(
		db,
		env.WA_GATEWAY_URL,
		env.WA_GATEWAY_TOKEN,
		treeId,
		session.name ?? session.phone ?? author,
		message,
		event.url.origin
	);
	if (event.platform?.ctx?.waitUntil) event.platform.ctx.waitUntil(task);
	else void task;

	return json({ ok: true });
};

export const PATCH: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer']);

	const body = (await event.request.json().catch(() => null)) as {
		id?: unknown;
		decision?: unknown;
		reason?: unknown;
	} | null;

	const id = typeof body?.id === 'string' ? body.id : '';
	const decision = body?.decision === 'approved' || body?.decision === 'rejected' ? body.decision : null;
	const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : null;
	if (!id || !decision) error(400, 'invalid_review');

	const existing = await db
		.prepare('SELECT ops, status FROM suggestions WHERE id = ? AND tree_id = ?')
		.bind(id, treeId)
		.first<{ ops: string; status: string }>();
	if (!existing) error(404, 'not_found');
	if (existing.status !== 'pending') return json({ ok: true });

	const now = Date.now();
	const reviewer = session.email.toLowerCase();
	const stmts: D1PreparedStatement[] = [
		db
			.prepare("UPDATE suggestions SET status = ?, reviewed_by = ?, reviewed_at = ?, reason = ? WHERE id = ? AND tree_id = ? AND status = 'pending'")
			.bind(decision, reviewer, now, reason, id, treeId)
	];

	if (decision === 'approved') {
		let ops: Op[] = [];
		try {
			ops = sanitizeOps(JSON.parse(existing.ops));
		} catch {
			ops = [];
		}
		for (const op of ops) {
			stmts.push(
				db
					.prepare('INSERT OR IGNORE INTO ops (tree_id, op_id, k, e, p, h, a, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
					.bind(treeId, op.id, op.k, op.e, JSON.stringify(op.p), op.h, reviewer, now)
			);
		}
		stmts.push(db.prepare('UPDATE trees SET updated_at = ? WHERE id = ?').bind(now, treeId));
	}

	await db.batch(stmts);
	return json({ ok: true });
};
