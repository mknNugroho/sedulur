import { ulid } from 'ulid';
import type { EntityKind, EntityMap, Family, Person } from '#lib/model/types.js';
import type { Graph } from '#lib/model/graph.js';
import { DELETED, diffFields, toFields } from './codec';
import type { Change } from './ops';

export const newId = () => ulid();

export function upsert<K extends EntityKind>(kind: K, prev: EntityMap[K] | undefined, next: EntityMap[K]): Change {
	const before = prev ? toFields(kind, prev as Record<string, unknown>) : {};
	const after = toFields(kind, next as Record<string, unknown>);
	return { kind, id: next.id, patch: diffFields(before, after) };
}

export function remove(kind: EntityKind, id: string): Change {
	return { kind, id, patch: { [DELETED]: true } };
}

export function newPerson(partial: Partial<Person> & { givenName: string }): Person {
	return {
		id: newId(),
		sex: 'U',
		living: true,
		privacy: 'family',
		...partial
	};
}

export function newFamily(partial: Partial<Family> = {}): Family {
	return { id: newId(), partnerIds: [], kind: 'married', children: [], ...partial };
}

export type RelativeKind = 'father' | 'mother' | 'parent' | 'spouse' | 'child' | 'sibling';

export type AddRelativeOptions = {
	familyId?: string;
	relation?: Family['children'][number]['relation'];
	marriage?: Family['marriage'];
};

function nextChildOrder(f: Family): number {
	return f.children.reduce((m, c) => Math.max(m, c.order ?? 0), 0) + 1;
}

function withChild(f: Family, personId: string, relation: Family['children'][number]['relation'] = 'biological'): Family {
	if (f.children.some((c) => c.personId === personId)) return f;
	return { ...f, children: [...f.children, { personId, relation, order: nextChildOrder(f) }] };
}

// Returns the changes needed to link `relativeId` to `personId`. When `create` is given
// the relative is a new person created in the same batch.
export function planAddRelative(
	g: Graph,
	personId: string,
	kind: RelativeKind,
	relativeId: string,
	create?: Person,
	opts: AddRelativeOptions = {}
): Change[] {
	const changes: Change[] = [];
	if (create) changes.push(upsert('person', undefined, create));
	const relSex = create?.sex ?? g.persons.get(relativeId)?.sex;

	if (kind === 'father' || kind === 'mother' || kind === 'parent') {
		const parentFams = g.familyAsChild.get(personId) ?? [];
		const target =
			(opts.familyId && parentFams.find((f) => f.id === opts.familyId)) ||
			parentFams.find((f) => f.partnerIds.length < 2 && !f.partnerIds.some((p) => g.persons.get(p)?.sex === relSex && relSex !== 'U'));
		if (target) {
			changes.push(upsert('family', target, { ...target, partnerIds: [...target.partnerIds, relativeId] }));
		} else {
			const fam = newFamily({ partnerIds: [relativeId], children: [{ personId, relation: opts.relation ?? 'biological', order: 1 }] });
			changes.push(upsert('family', undefined, fam));
		}
		return changes;
	}

	if (kind === 'spouse') {
		const single = (g.familiesAsPartner.get(personId) ?? []).find((f) => f.partnerIds.length === 1);
		if (single) changes.push(upsert('family', single, { ...single, partnerIds: [...single.partnerIds, relativeId], ...(opts.marriage ? { marriage: opts.marriage } : {}) }));
		else changes.push(upsert('family', undefined, newFamily({ partnerIds: [personId, relativeId], ...(opts.marriage ? { marriage: opts.marriage } : {}) })));
		return changes;
	}

	if (kind === 'child') {
		const fams = g.familiesAsPartner.get(personId) ?? [];
		let target = opts.familyId ? fams.find((f) => f.id === opts.familyId) : undefined;
		if (!target && opts.familyId === undefined && fams.length === 1) target = fams[0];
		if (!target && opts.familyId === undefined) target = fams.find((f) => f.partnerIds.length === 1);
		if (target) changes.push(upsert('family', target, withChild(target, relativeId, opts.relation)));
		else
			changes.push(
				upsert('family', undefined, newFamily({ partnerIds: [personId], children: [{ personId: relativeId, relation: opts.relation ?? 'biological', order: 1 }] }))
			);
		return changes;
	}

	// sibling: join the person's birth family, creating an empty one if needed
	const fams = g.familyAsChild.get(personId) ?? [];
	const target = (opts.familyId && fams.find((f) => f.id === opts.familyId)) || fams[0];
	if (target) changes.push(upsert('family', target, withChild(target, relativeId, opts.relation)));
	else
		changes.push(
			upsert(
				'family',
				undefined,
				newFamily({
					kind: 'unknown',
					children: [
						{ personId, relation: 'biological', order: 1 },
						{ personId: relativeId, relation: opts.relation ?? 'biological', order: 2 }
					]
				})
			)
		);
	return changes;
}

export function planUnlink(g: Graph, personId: string, otherId: string, kind: 'parent' | 'spouse' | 'child'): Change[] {
	const changes: Change[] = [];
	if (kind === 'parent') {
		for (const f of g.familyAsChild.get(personId) ?? []) {
			if (f.partnerIds.includes(otherId)) changes.push(upsert('family', f, { ...f, partnerIds: f.partnerIds.filter((p) => p !== otherId) }));
		}
	} else if (kind === 'child') {
		for (const f of g.familiesAsPartner.get(personId) ?? []) {
			if (f.children.some((c) => c.personId === otherId))
				changes.push(upsert('family', f, { ...f, children: f.children.filter((c) => c.personId !== otherId) }));
		}
	} else {
		for (const f of g.familiesAsPartner.get(personId) ?? []) {
			if (!f.partnerIds.includes(otherId)) continue;
			if (f.children.length === 0) changes.push(remove('family', f.id));
			else changes.push(upsert('family', f, { ...f, partnerIds: f.partnerIds.filter((p) => p !== otherId) }));
		}
	}
	return changes;
}

export function planDeletePerson(g: Graph, personId: string): Change[] {
	const changes: Change[] = [remove('person', personId)];
	const touched = new Set<string>();
	for (const f of [...(g.familiesAsPartner.get(personId) ?? []), ...(g.familyAsChild.get(personId) ?? [])]) {
		if (touched.has(f.id)) continue;
		touched.add(f.id);
		const next = { ...f, partnerIds: f.partnerIds.filter((p) => p !== personId), children: f.children.filter((c) => c.personId !== personId) };
		if (next.partnerIds.length + next.children.length <= 1 && next.children.length === 0) changes.push(remove('family', f.id));
		else changes.push(upsert('family', f, next));
	}
	for (const [kind, map] of [
		['event', g.events],
		['media', g.media],
		['note', g.notes]
	] as const) {
		for (const item of map.values()) {
			if (item.personIds.includes(personId))
				changes.push(upsert(kind, item as never, { ...item, personIds: item.personIds.filter((p) => p !== personId) } as never));
		}
	}
	return changes;
}

function fillEmpty<T extends object>(keep: T, drop: T): T {
	const out = { ...keep } as Record<string, unknown>;
	for (const [k, v] of Object.entries(drop)) {
		if (k === 'id') continue;
		const cur = out[k];
		const empty = cur === undefined || cur === null || cur === '' || (Array.isArray(cur) && cur.length === 0);
		if (empty && v !== undefined) out[k] = v;
	}
	return out as T;
}

export function planMergePersons(g: Graph, keepId: string, dropId: string): Change[] {
	const keep = g.persons.get(keepId);
	const drop = g.persons.get(dropId);
	if (!keep || !drop || keepId === dropId) return [];
	const merged = fillEmpty(keep, drop);
	const nicks = new Set([...(keep.nickname ?? []), ...(drop.nickname ?? [])]);
	if (fullName(drop) !== fullName(keep)) nicks.add(fullName(drop));
	merged.nickname = [...nicks].filter(Boolean);
	merged.birth = { ...drop.birth, ...keep.birth };
	merged.death = keep.death || drop.death ? { ...drop.death, ...keep.death } : undefined;
	const changes: Change[] = [upsert('person', keep, merged)];

	for (const f of g.families.values()) {
		let next = f;
		if (f.partnerIds.includes(dropId)) {
			const ids = f.partnerIds.map((p) => (p === dropId ? keepId : p));
			next = { ...next, partnerIds: [...new Set(ids)] };
		}
		if (f.children.some((c) => c.personId === dropId)) {
			const has = f.children.some((c) => c.personId === keepId);
			next = {
				...next,
				children: has ? f.children.filter((c) => c.personId !== dropId) : f.children.map((c) => (c.personId === dropId ? { ...c, personId: keepId } : c))
			};
		}
		if (next !== f) changes.push(upsert('family', f, next));
	}
	for (const [kind, map] of [
		['event', g.events],
		['media', g.media],
		['note', g.notes]
	] as const) {
		for (const item of map.values()) {
			if (!item.personIds.includes(dropId)) continue;
			const ids = [...new Set(item.personIds.map((p) => (p === dropId ? keepId : p)))];
			changes.push(upsert(kind, item as never, { ...item, personIds: ids } as never));
		}
	}
	changes.push(remove('person', dropId));
	return changes;
}

function fullName(p: Person): string {
	return [p.givenName, p.surname].filter(Boolean).join(' ');
}

export function childFamilyOptions(g: Graph, personId: string): { familyId: string; label: string; spouseId?: string }[] {
	const out: { familyId: string; label: string; spouseId?: string }[] = [];
	for (const f of g.familiesAsPartner.get(personId) ?? []) {
		const spouse = f.partnerIds.find((p) => p !== personId);
		const sp = spouse ? g.persons.get(spouse) : undefined;
		out.push({ familyId: f.id, spouseId: sp?.id, label: sp ? fullName(sp) : '' });
	}
	return out;
}

