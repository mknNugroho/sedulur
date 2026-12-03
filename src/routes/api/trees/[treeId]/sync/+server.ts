import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth, requireRole } from '#lib/server/db.js';
import { isSafeKey, isValidOp } from '#lib/db/ops.js';
import type { Op, Patch } from '#lib/db/db.js';

function sanitizePatch(patch: Patch): Patch {
	const clean: Patch = {};
	for (const [k, v] of Object.entries(patch)) {
		if (isSafeKey(k)) clean[k] = v;
	}
	return clean;
}

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const afterRaw = Number(event.url.searchParams.get('after') ?? '0');
	const after = Number.isFinite(afterRaw) && afterRaw >= 0 ? Math.floor(afterRaw) : 0;
	const limit = 2000;

	const { results } = await db
		.prepare('SELECT seq, op_id, k, e, p, h, a FROM ops WHERE tree_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
		.bind(treeId, after, limit)
		.all<{ seq: number; op_id: string; k: Op['k']; e: string; p: string; h: string; a: string | null }>();

	const ops: Op[] = [];
	let lastSeq = after;
	for (const r of results) {
		lastSeq = r.seq;
		try {
			const parsed = JSON.parse(r.p) as Patch;
			const op: Op = { id: r.op_id, k: r.k, e: r.e, p: parsed, h: r.h, ...(r.a ? { a: r.a } : {}) };
			if (isValidOp(op)) ops.push(op);
		} catch {
			// skip malformed row
		}
	}

	return json({ ops, lastSeq, hasMore: results.length === limit }, { headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const treeId = event.params.treeId;
	await requireRole(db, treeId, session.email, ['owner', 'writer']);

	const body = (await event.request.json().catch(() => null)) as { ops?: unknown } | null;
	if (!Array.isArray(body?.ops)) error(400, 'invalid_ops');

	const validOps = body.ops.filter(isValidOp).slice(0, 2000);
	if (!validOps.length) return json({ pushed: 0 });

	const now = Date.now();
	const author = session.email.toLowerCase();
	const stmts = validOps.map((op) =>
		db
			.prepare('INSERT OR IGNORE INTO ops (tree_id, op_id, k, e, p, h, a, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(treeId, op.id, op.k, op.e, JSON.stringify(sanitizePatch(op.p)), op.h, author, now)
	);
	stmts.push(db.prepare('UPDATE trees SET updated_at = ? WHERE id = ?').bind(now, treeId));

	await db.batch(stmts);
	return json({ pushed: validOps.length });
};
