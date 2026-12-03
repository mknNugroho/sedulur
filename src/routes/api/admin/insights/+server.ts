import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireSuperadmin } from '#lib/server/db.js';
import type { Person } from '#lib/model/types.js';

type TreeRow = {
	id: string;
	name: string;
	owner_email: string;
	created_at: number;
	updated_at: number;
	member_count: number;
};

type PersonOpRow = {
	tree_id: string;
	e: string;
	p: string;
	created_at: number;
};

type CountRow = { label: string; n: number };

export const GET: RequestHandler = async (event) => {
	const { db } = await requireSuperadmin(event);
	const now = Date.now();
	const sevenDaysAgo = now - 6 * 86_400_000;
	// Align to start of day (UTC+7 / local-friendly: use UTC day bucket)
	const dayMs = 86_400_000;
	const startBucket = Math.floor(sevenDaysAgo / dayMs) * dayMs;

	const [treesRes, personOpsRes, suggRes, otpRes, activityRes, usersProviderRes] = await Promise.all([
		db
			.prepare(
				`SELECT t.id, t.name, t.owner_email, t.created_at, t.updated_at, COUNT(m.email) AS member_count
				 FROM trees t
				 LEFT JOIN tree_members m ON m.tree_id = t.id
				 GROUP BY t.id
				 ORDER BY t.updated_at DESC`
			)
			.all<TreeRow>(),
		db.prepare("SELECT tree_id, e, p, created_at FROM ops WHERE k = 'person' ORDER BY seq ASC").all<PersonOpRow>(),
		db.prepare('SELECT status AS label, COUNT(*) AS n FROM suggestions GROUP BY status').all<CountRow>(),
		db.prepare('SELECT status AS label, COUNT(*) AS n FROM otp_logs GROUP BY status').all<CountRow>(),
		db
			.prepare('SELECT CAST(created_at / 86400000 AS INTEGER) AS day_bucket, COUNT(*) AS n FROM ops WHERE created_at >= ? GROUP BY day_bucket ORDER BY day_bucket ASC')
			.bind(startBucket)
			.all<{ day_bucket: number; n: number }>(),
		db.prepare("SELECT COALESCE(auth_provider, 'google') AS label, COUNT(*) AS n FROM users GROUP BY label").all<CountRow>()
	]);

	// Fold person ops into materialized Person records per (tree_id, person_id)
	const treeMap = new Map<string, TreeRow>(treesRes.results.map((t) => [t.id, t]));
	const personMap = new Map<string, Partial<Person> & { _deleted?: boolean; _treeId: string; _createdAt: number }>();

	for (const op of personOpsRes.results) {
		const key = `${op.tree_id}:${op.e}`;
		let cur = personMap.get(key);
		if (!cur) {
			cur = { id: op.e, _treeId: op.tree_id, _createdAt: op.created_at };
			personMap.set(key, cur);
		}
		try {
			const patch = JSON.parse(op.p) as Record<string, unknown>;
			Object.assign(cur, patch);
		} catch {
			// skip malformed JSON patch
		}
	}

	const treeStats = new Map<string, { total: number; living: number; deceased: number }>();
	const people: Array<{
		id: string;
		treeId: string;
		treeName: string;
		name: string;
		sex: 'M' | 'F' | 'U';
		living: boolean;
		birthYear?: number;
		privacy: 'family' | 'private';
		createdAt: number;
	}> = [];

	let male = 0;
	let female = 0;
	let unknownSex = 0;
	let living = 0;
	let deceased = 0;

	for (const p of personMap.values()) {
		if (p._deleted) continue;
		const tStats = treeStats.get(p._treeId) ?? { total: 0, living: 0, deceased: 0 };
		tStats.total += 1;

		const isLiving = p.living !== false;
		if (isLiving) {
			living += 1;
			tStats.living += 1;
		} else {
			deceased += 1;
			tStats.deceased += 1;
		}
		treeStats.set(p._treeId, tStats);

		const sex: 'M' | 'F' | 'U' = p.sex === 'M' || p.sex === 'F' ? p.sex : 'U';
		if (sex === 'M') male += 1;
		else if (sex === 'F') female += 1;
		else unknownSex += 1;

		const fullName = [p.givenName, p.surname].filter(Boolean).join(' ').trim() || '(Tanpa nama)';
		const birthYear = typeof p.birth?.date?.y === 'number' ? p.birth.date.y : undefined;

		people.push({
			id: p.id ?? '',
			treeId: p._treeId,
			treeName: treeMap.get(p._treeId)?.name ?? p._treeId,
			name: fullName,
			sex,
			living: isLiving,
			birthYear,
			privacy: p.privacy === 'private' ? 'private' : 'family',
			createdAt: p._createdAt
		});
	}

	people.sort((a, b) => a.name.localeCompare(b.name));

	const trees = treesRes.results.map((t) => {
		const s = treeStats.get(t.id) ?? { total: 0, living: 0, deceased: 0 };
		return {
			id: t.id,
			name: t.name,
			ownerEmail: t.owner_email,
			memberCount: t.member_count,
			personCount: s.total,
			livingCount: s.living,
			deceasedCount: s.deceased,
			createdAt: t.created_at,
			updatedAt: t.updated_at
		};
	});

	// Build 7-day activity series
	const activityMap = new Map(activityRes.results.map((r) => [r.day_bucket, r.n]));
	const startDayBucket = Math.floor(startBucket / dayMs);
	const activity7d = Array.from({ length: 7 }, (_, i) => {
		const bucket = startDayBucket + i;
		return {
			dateMs: bucket * dayMs,
			count: activityMap.get(bucket) ?? 0
		};
	});

	const toRecord = (rows: CountRow[]) => Object.fromEntries(rows.map((r) => [r.label, r.n]));

	return json({
		trees,
		people,
		charts: {
			sex: { male, female, unknown: unknownSex },
			living: { living, deceased },
			providers: toRecord(usersProviderRes.results),
			suggestions: toRecord(suggRes.results),
			otp: toRecord(otpRes.results),
			activity7d
		}
	});
};
