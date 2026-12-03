import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAuth } from '#lib/server/db.js';
import type { TreeRole } from '#lib/model/types.js';

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const email = session.email.toLowerCase();
	const { results } = await db
		.prepare(
			`SELECT t.id, t.name, t.home_person_id, t.owner_email, t.created_at, m.role, m.claimed_person_id
			 FROM trees t
			 JOIN tree_members m ON m.tree_id = t.id
			 WHERE m.email = ?
			 ORDER BY t.updated_at DESC`
		)
		.bind(email)
		.all<{
			id: string;
			name: string;
			home_person_id: string | null;
			owner_email: string;
			created_at: number;
			role: Exclude<TreeRole, 'local'>;
			claimed_person_id: string | null;
		}>();

	return json({
		trees: results.map((r) => ({
			id: r.id,
			name: r.name,
			homePersonId: r.home_person_id ?? undefined,
			claimedPersonId: r.claimed_person_id ?? undefined,
			ownerEmail: r.owner_email,
			createdAt: r.created_at,
			role: r.role
		}))
	});
};

export const POST: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const body = (await event.request.json().catch(() => null)) as {
		id?: unknown;
		name?: unknown;
		homePersonId?: unknown;
		createdAt?: unknown;
	} | null;

	const id = typeof body?.id === 'string' ? body.id.trim() : '';
	const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
	const homePersonId = typeof body?.homePersonId === 'string' && body.homePersonId ? body.homePersonId : null;
	if (!id || id.length > 64 || !name) {
		error(400, 'invalid_tree');
	}

	const now = Date.now();
	const createdAt = typeof body?.createdAt === 'number' && Number.isFinite(body.createdAt) ? body.createdAt : now;
	const email = session.email.toLowerCase();

	await db.batch([
		db
			.prepare('INSERT INTO trees (id, name, home_person_id, owner_email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
			.bind(id, name, homePersonId, email, createdAt, now),
		db
			.prepare('INSERT INTO tree_members (tree_id, email, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)')
			.bind(id, email, 'owner', email, now)
	]);

	return json({
		tree: {
			id,
			name,
			homePersonId: homePersonId ?? undefined,
			ownerEmail: email,
			createdAt,
			role: 'owner' as const
		}
	});
};
