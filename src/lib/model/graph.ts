import { sortKey } from './fuzzy-date';
import type { Family, LifeEvent, Media, Note, Person, Place } from './types';

export type TreeData = {
	persons: Map<string, Person>;
	families: Map<string, Family>;
	places: Map<string, Place>;
	events: Map<string, LifeEvent>;
	media: Map<string, Media>;
	notes: Map<string, Note>;
};

export type Graph = TreeData & {
	familiesAsPartner: Map<string, Family[]>;
	familyAsChild: Map<string, Family[]>;
};

export function emptyTreeData(): TreeData {
	return {
		persons: new Map(),
		families: new Map(),
		places: new Map(),
		events: new Map(),
		media: new Map(),
		notes: new Map()
	};
}

export function buildGraph(data: TreeData): Graph {
	const familiesAsPartner = new Map<string, Family[]>();
	const familyAsChild = new Map<string, Family[]>();
	for (const f of data.families.values()) {
		for (const p of f.partnerIds) {
			if (!data.persons.has(p)) continue;
			(familiesAsPartner.get(p) ?? familiesAsPartner.set(p, []).get(p)!).push(f);
		}
		for (const c of f.children) {
			if (!data.persons.has(c.personId)) continue;
			(familyAsChild.get(c.personId) ?? familyAsChild.set(c.personId, []).get(c.personId)!).push(f);
		}
	}
	return { ...data, familiesAsPartner, familyAsChild };
}

function existing(g: Graph, ids: string[]): Person[] {
	return ids.map((id) => g.persons.get(id)).filter((p): p is Person => !!p);
}

export function parentsOf(g: Graph, personId: string, onlyBiological = false): Person[] {
	const out = new Set<string>();
	for (const f of g.familyAsChild.get(personId) ?? []) {
		const link = f.children.find((c) => c.personId === personId);
		if (onlyBiological && link && link.relation !== 'biological') continue;
		f.partnerIds.forEach((p) => out.add(p));
	}
	return existing(g, [...out]);
}

export function fatherOf(g: Graph, personId: string): Person | undefined {
	return parentsOf(g, personId, true).find((p) => p.sex === 'M');
}

export function motherOf(g: Graph, personId: string): Person | undefined {
	return parentsOf(g, personId, true).find((p) => p.sex === 'F');
}

export function spousesOf(g: Graph, personId: string): Person[] {
	const out: string[] = [];
	for (const f of g.familiesAsPartner.get(personId) ?? []) {
		for (const p of f.partnerIds) if (p !== personId && !out.includes(p)) out.push(p);
	}
	return existing(g, out);
}

export function childrenOf(g: Graph, personId: string): Person[] {
	const out: string[] = [];
	for (const f of g.familiesAsPartner.get(personId) ?? []) {
		for (const c of f.children) if (!out.includes(c.personId)) out.push(c.personId);
	}
	return sortByBirth(existing(g, out));
}

export function siblingsOf(g: Graph, personId: string): { person: Person; half: boolean }[] {
	const myParents = new Set(parentsOf(g, personId).map((p) => p.id));
	const seen = new Map<string, Person>();
	for (const f of g.familyAsChild.get(personId) ?? []) {
		for (const c of f.children) {
			if (c.personId === personId) continue;
			const p = g.persons.get(c.personId);
			if (p) seen.set(p.id, p);
		}
		for (const parentId of f.partnerIds) {
			for (const f2 of g.familiesAsPartner.get(parentId) ?? []) {
				for (const c of f2.children) {
					if (c.personId === personId) continue;
					const p = g.persons.get(c.personId);
					if (p) seen.set(p.id, p);
				}
			}
		}
	}
	return sortByBirth([...seen.values()]).map((person) => {
		const theirs = new Set(parentsOf(g, person.id).map((p) => p.id));
		const shared = [...myParents].filter((id) => theirs.has(id)).length;
		const half = !(shared >= 2 || (shared === myParents.size && shared === theirs.size && shared > 0));
		return { person, half };
	});
}

export function sortByBirth(list: Person[]): Person[] {
	return [...list].sort((a, b) => {
		const ka = sortKey(a.birth?.date);
		const kb = sortKey(b.birth?.date);
		if (ka !== kb) return ka - kb;
		return (a.birthOrder ?? 1e9) - (b.birthOrder ?? 1e9);
	});
}

export function ancestorsWithDepth(g: Graph, personId: string, maxDepth = 30): Map<string, number> {
	const depth = new Map<string, number>([[personId, 0]]);
	let frontier = [personId];
	for (let d = 1; d <= maxDepth && frontier.length; d++) {
		const next: string[] = [];
		for (const id of frontier) {
			for (const p of parentsOf(g, id, true)) {
				if (!depth.has(p.id)) {
					depth.set(p.id, d);
					next.push(p.id);
				}
			}
		}
		frontier = next;
	}
	return depth;
}

export function descendantIds(g: Graph, personId: string): Set<string> {
	const out = new Set<string>();
	const stack = [personId];
	while (stack.length) {
		const id = stack.pop()!;
		for (const c of childrenOf(g, id)) {
			if (!out.has(c.id)) {
				out.add(c.id);
				stack.push(c.id);
			}
		}
	}
	return out;
}

// Generation number relative to the root person: ancestors negative, descendants positive.
export function generations(g: Graph, rootId: string): Map<string, number> {
	const gen = new Map<string, number>([[rootId, 0]]);
	const queue = [rootId];
	while (queue.length) {
		const id = queue.shift()!;
		const cur = gen.get(id)!;
		const step = (pid: string, v: number) => {
			if (!gen.has(pid)) {
				gen.set(pid, v);
				queue.push(pid);
			}
		};
		parentsOf(g, id).forEach((p) => step(p.id, cur - 1));
		childrenOf(g, id).forEach((p) => step(p.id, cur + 1));
		spousesOf(g, id).forEach((p) => step(p.id, cur));
	}
	return gen;
}

export function ancestorsOf(g: Graph, rootId: string): Set<string> {
	const out = new Set<string>();
	const stack = [rootId];
	while (stack.length) {
		const id = stack.pop()!;
		for (const p of parentsOf(g, id)) {
			if (!out.has(p.id)) {
				out.add(p.id);
				stack.push(p.id);
			}
		}
	}
	return out;
}

export function placeUsage(g: Graph, placeId: string): { person: Person; role: 'birth' | 'death' | 'burial' }[] {
	const out: { person: Person; role: 'birth' | 'death' | 'burial' }[] = [];
	for (const p of g.persons.values()) {
		if (p.birth?.placeId === placeId) out.push({ person: p, role: 'birth' });
		if (p.death?.placeId === placeId) out.push({ person: p, role: 'death' });
		if (p.death?.burialPlaceId === placeId) out.push({ person: p, role: 'burial' });
	}
	return out;
}

export function extractBranch(g: Graph, rootId: string): Graph {
	const td = emptyTreeData();
	if (!g.persons.has(rootId)) return buildGraph(td);

	const ids = descendantIds(g, rootId);
	ids.add(rootId);
	for (const pid of [...ids]) {
		for (const sp of spousesOf(g, pid)) ids.add(sp.id);
	}

	const placeIds = new Set<string>();
	for (const pid of ids) {
		const p = g.persons.get(pid);
		if (!p) continue;
		td.persons.set(pid, p);
		if (p.birth?.placeId) placeIds.add(p.birth.placeId);
		if (p.death?.placeId) placeIds.add(p.death.placeId);
		if (p.death?.burialPlaceId) placeIds.add(p.death.burialPlaceId);
	}

	for (const f of g.families.values()) {
		const partnerIds = f.partnerIds.filter((pid) => ids.has(pid));
		const children = f.children.filter((c) => ids.has(c.personId));
		// Only include families whose partners are part of this branch (exclude rootId's parent family)
		if (!partnerIds.length) continue;
		td.families.set(f.id, { ...f, partnerIds, children });
		if (f.marriage?.placeId) placeIds.add(f.marriage.placeId);
	}

	for (const plId of placeIds) {
		const pl = g.places.get(plId);
		if (pl) td.places.set(plId, pl);
	}

	return buildGraph(td);
}
