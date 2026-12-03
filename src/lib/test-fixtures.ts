import { buildGraph, emptyTreeData, type Graph } from '#lib/model/graph.js';
import type { Family, Person } from '#lib/model/types.js';

export function person(id: string, sex: Person['sex'], y?: number): Person {
	return { id, givenName: id, sex, living: true, privacy: 'family', ...(y ? { birth: { date: { y } } } : {}) };
}

export function family(id: string, partners: string[], children: string[]): Family {
	return { id, partnerIds: partners, kind: 'married', children: children.map((c, i) => ({ personId: c, relation: 'biological', order: i + 1 })) };
}

//            kakek ── nenek
//         ┌─────┴──────┐
//   ayah(1950)──ibu   paman(1945)──tante
//      ┌──┴──┐            │
//    ego(80) adik(85)  sepupu
//      │
//    anak──menantu
//      │
//    cucu
export function sampleGraph(): Graph {
	const d = emptyTreeData();
	for (const p of [
		person('kakek', 'M', 1920),
		person('nenek', 'F', 1925),
		person('ayah', 'M', 1950),
		person('ibu', 'F', 1955),
		person('paman', 'M', 1945),
		person('tante', 'F', 1948),
		person('ego', 'M', 1980),
		person('adik', 'F', 1985),
		person('sepupu', 'F', 1975),
		person('istri', 'F', 1982),
		person('anak', 'M', 2010),
		person('menantu', 'F', 2012),
		person('cucu', 'F', 2035),
		person('mertua', 'M', 1955)
	])
		d.persons.set(p.id, p);
	for (const f of [
		family('f1', ['kakek', 'nenek'], ['paman', 'ayah']),
		family('f2', ['ayah', 'ibu'], ['ego', 'adik']),
		family('f3', ['paman', 'tante'], ['sepupu']),
		family('f4', ['ego', 'istri'], ['anak']),
		family('f5', ['anak', 'menantu'], ['cucu']),
		family('f6', ['mertua'], ['istri'])
	])
		d.families.set(f.id, f);
	return buildGraph(d);
}
