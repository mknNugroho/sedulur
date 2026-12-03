import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '#lib/server/db.js';
import { DELETED, materialize } from '#lib/db/codec.js';
import type { FieldValue } from '#lib/db/db.js';
import type { EntityKind, Family, LifeEvent, Person, Place } from '#lib/model/types.js';

type ShareRow = {
	token: string;
	tree_id: string;
	access_code: string | null;
	hide_private: number;
	hide_living: number;
	allow_suggestions: number;
	expires_at: number | null;
	revoked_at: number | null;
};

type OpRow = {
	k: EntityKind;
	e: string;
	p: string;
};

async function loadPublicTree(db: D1Database, share: ShareRow) {
	const [tree, opsRes] = await Promise.all([
		db.prepare('SELECT id, name, home_person_id FROM trees WHERE id = ?').bind(share.tree_id).first<{
			id: string;
			name: string;
			home_person_id: string | null;
		}>(),
		db
			.prepare("SELECT k, e, p FROM ops WHERE tree_id = ? AND k IN ('person', 'family', 'place', 'event') ORDER BY seq ASC")
			.bind(share.tree_id)
			.all<OpRow>()
	]);
	if (!tree) error(404, 'tree_not_found');

	const fieldMaps = {
		person: new Map<string, Record<string, FieldValue>>(),
		family: new Map<string, Record<string, FieldValue>>(),
		place: new Map<string, Record<string, FieldValue>>(),
		event: new Map<string, Record<string, FieldValue>>()
	};

	for (const op of opsRes.results) {
		if (!(op.k in fieldMaps)) continue;
		const map = fieldMaps[op.k as keyof typeof fieldMaps];
		const cur = map.get(op.e) ?? {};
		try {
			const patch = JSON.parse(op.p) as Record<string, FieldValue>;
			Object.assign(cur, patch);
			map.set(op.e, cur);
		} catch {
			// skip malformed op
		}
	}

	const hiddenPersonIds = new Set<string>();
	const persons: Person[] = [];
	for (const [id, fields] of fieldMaps.person) {
		if (fields[DELETED]) continue;
		const person = materialize('person', id, fields) as Person;
		if (share.hide_private === 1 && person.privacy === 'private') {
			hiddenPersonIds.add(id);
			continue;
		}
		// Never expose personal contacts in public share
		const { contacts: _contacts, ...withoutContacts } = person;
		if (share.hide_living !== 0 && person.living) {
			const { birth: _birth, bio: _bio, ...safeLiving } = withoutContacts;
			persons.push(safeLiving);
		} else {
			persons.push(withoutContacts);
		}
	}

	const families: Family[] = [];
	for (const [id, fields] of fieldMaps.family) {
		if (fields[DELETED]) continue;
		const fam = materialize('family', id, fields) as Family;
		families.push({
			...fam,
			partnerIds: fam.partnerIds.filter((pid) => !hiddenPersonIds.has(pid)),
			children: fam.children.filter((c) => !hiddenPersonIds.has(c.personId))
		});
	}

	const places: Place[] = [];
	for (const [id, fields] of fieldMaps.place) {
		if (fields[DELETED]) continue;
		places.push(materialize('place', id, fields) as Place);
	}

	const events: LifeEvent[] = [];
	for (const [id, fields] of fieldMaps.event) {
		if (fields[DELETED]) continue;
		const ev = materialize('event', id, fields) as LifeEvent;
		events.push({
			...ev,
			personIds: ev.personIds.filter((pid) => !hiddenPersonIds.has(pid))
		});
	}

	await db.prepare('UPDATE public_shares SET view_count = view_count + 1 WHERE token = ?').bind(share.token).run();

	return {
		requiresCode: false,
		hideLiving: share.hide_living !== 0,
		allowSuggestions: share.allow_suggestions !== 0,
		expiresAt: share.expires_at ?? undefined,
		tree: {
			id: tree.id,
			name: tree.name,
			homePersonId: tree.home_person_id && !hiddenPersonIds.has(tree.home_person_id) ? tree.home_person_id : undefined
		},
		persons,
		families,
		places,
		events
	};
}

async function getValidShare(db: D1Database, token: string): Promise<ShareRow> {
	const share = await db
		.prepare('SELECT token, tree_id, access_code, hide_private, hide_living, allow_suggestions, expires_at, revoked_at FROM public_shares WHERE token = ?')
		.bind(token)
		.first<ShareRow>();
	if (!share || share.revoked_at) error(404, 'share_not_found');
	if (share.expires_at && share.expires_at < Date.now()) error(410, 'share_expired');
	return share;
}

export const GET: RequestHandler = async (event) => {
	const db = await getDb(event);
	const share = await getValidShare(db, event.params.token);

	if (share.access_code) {
		const tree = await db.prepare('SELECT name FROM trees WHERE id = ?').bind(share.tree_id).first<{ name: string }>();
		return json({
			requiresCode: true,
			treeName: tree?.name ?? 'Sedulur',
			expiresAt: share.expires_at ?? undefined
		});
	}

	return json(await loadPublicTree(db, share), { headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async (event) => {
	const db = await getDb(event);
	const share = await getValidShare(db, event.params.token);
	const body = (await event.request.json().catch(() => null)) as { code?: unknown } | null;
	const code = typeof body?.code === 'string' ? body.code.trim() : '';

	if (share.access_code && code !== share.access_code) {
		error(403, 'invalid_code');
	}

	return json(await loadPublicTree(db, share), { headers: { 'cache-control': 'no-store' } });
};
