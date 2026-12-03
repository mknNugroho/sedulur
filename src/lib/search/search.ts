import MiniSearch from 'minisearch';
import type { Graph } from '#lib/model/graph.js';
import { fullName, normalizeTerm } from '#lib/model/names.js';
import { formatYear } from '#lib/model/fuzzy-date.js';
import type { Place } from '#lib/model/types.js';
import { m } from '#lib/paraglide/messages.js';

export type SearchDoc = {
	id: string;
	type: 'person' | 'place' | 'event';
	name: string;
	nickname: string;
	places: string;
	text: string;
	tags: string;
	year: number | null;
	living: boolean | null;
	regency: string;
};

function placeText(p: Place | undefined): string {
	if (!p) return '';
	const a = p.adminArea ?? {};
	return [p.name, a.village, a.district, a.regency, a.province].filter(Boolean).join(' ');
}

export function buildDocs(g: Graph): SearchDoc[] {
	const docs: SearchDoc[] = [];
	for (const p of g.persons.values()) {
		const places = [p.birth?.placeId, p.death?.placeId, p.death?.burialPlaceId].map((id) => (id ? g.places.get(id) : undefined));
		docs.push({
			id: p.id,
			type: 'person',
			name: fullName(p),
			nickname: (p.nickname ?? []).join(' '),
			places: places.map(placeText).join(' '),
			text: [p.bio ?? '', p.clan?.name ?? ''].join(' '),
			tags: (p.tags ?? []).join(' '),
			year: p.birth?.date?.y ?? null,
			living: p.living,
			regency: places.find(Boolean)?.adminArea?.regency ?? ''
		});
	}
	for (const pl of g.places.values()) {
		docs.push({ id: pl.id, type: 'place', name: pl.name, nickname: '', places: placeText(pl), text: [pl.address, pl.note].filter(Boolean).join(' '), tags: pl.kind, year: null, living: null, regency: pl.adminArea?.regency ?? '' });
	}
	for (const e of g.events.values()) {
		docs.push({ id: e.id, type: 'event', name: e.title, nickname: '', places: placeText(e.placeId ? g.places.get(e.placeId) : undefined), text: e.note ?? '', tags: e.type, year: e.date?.y ?? null, living: null, regency: '' });
	}
	return docs;
}

export function createIndex(docs: SearchDoc[]): MiniSearch<SearchDoc> {
	const ms = new MiniSearch<SearchDoc>({
		fields: ['name', 'nickname', 'places', 'text', 'tags'],
		storeFields: ['type', 'name', 'year', 'living', 'regency'],
		processTerm: (t) => normalizeTerm(t),
		searchOptions: {
			boost: { name: 3, nickname: 2.5, places: 1, text: 0.6, tags: 0.8 },
			fuzzy: (term) => (term.length <= 3 ? 0 : term.length <= 6 ? 1 : 0.2),
			prefix: true,
			combineWith: 'AND'
		}
	});
	ms.addAll(docs);
	return ms;
}

export type SearchHit = { id: string; type: SearchDoc['type']; name: string; score: number; year: number | null };

export function search(index: MiniSearch<SearchDoc>, query: string, opts: { type?: SearchDoc['type']; limit?: number } = {}): SearchHit[] {
	const q = query.trim();
	if (!q) return [];
	let hits = index.search(q, { filter: opts.type ? (r) => r.type === opts.type : undefined });
	if (!hits.length) hits = index.search(q, { combineWith: 'OR', filter: opts.type ? (r) => r.type === opts.type : undefined });
	return hits.slice(0, opts.limit ?? 50).map((h) => ({ id: h.id, type: h.type, name: h.name, score: h.score, year: h.year }));
}

export function personContext(g: Graph, personId: string): string {
	const p = g.persons.get(personId);
	if (!p) return '';
	const parts: string[] = [];
	const parent = [...(g.familyAsChild.get(personId) ?? [])]
		.flatMap((f) => f.partnerIds)
		.map((id) => g.persons.get(id))
		.find(Boolean);
	if (parent) {
		parts.push(m.child_of({ name: fullName(parent) }));
	} else {
		const spouse = (g.familiesAsPartner.get(personId) ?? [])
			.flatMap((f) => f.partnerIds)
			.filter((id) => id !== personId)
			.map((id) => g.persons.get(id))
			.find(Boolean);
		if (spouse) parts.push(m.spouse_of({ name: fullName(spouse) }));
	}
	const place = p.birth?.placeId
		? g.places.get(p.birth.placeId)
		: p.death?.burialPlaceId
			? g.places.get(p.death.burialPlaceId)
			: undefined;
	if (place) parts.push(place.adminArea?.regency || place.name);
	return parts.join(' · ');
}
