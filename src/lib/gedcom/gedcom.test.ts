import { describe, expect, it } from 'vitest';
import { buildGraph } from '#lib/model/graph.js';
import { exportGedcom, importGedcom } from './gedcom';
import { importCsv, CSV_TEMPLATE } from './csv';
import { sampleGraph } from '#lib/test-fixtures.js';

describe('gedcom', () => {
	it('round-trips persons and families', () => {
		const g = sampleGraph();
		const text = exportGedcom(g);
		expect(text).toContain('2 VERS 7.0');
		const back = importGedcom(text);
		expect(back.persons.size).toBe(g.persons.size);
		expect(back.families.size).toBe(g.families.size);
	});
	it('parses dates and places', () => {
		const r = importGedcom(`0 HEAD\n0 @I1@ INDI\n1 NAME Siti /Aminah/\n1 SEX F\n1 BIRT\n2 DATE ABT 1950\n2 PLAC Kudus, Jawa Tengah\n1 DEAT\n2 DATE 3 MAR 2001\n0 TRLR`);
		const p = [...r.persons.values()][0];
		expect(p.givenName).toBe('Siti');
		expect(p.surname).toBe('Aminah');
		expect(p.birth?.date).toMatchObject({ y: 1950, qualifier: 'about' });
		expect(p.death?.date).toMatchObject({ y: 2001, m: 3, d: 3 });
		expect(p.living).toBe(false);
		expect(r.places.size).toBe(1);
	});
});

describe('csv', () => {
	it('imports template', () => {
		const r = importCsv(CSV_TEMPLATE);
		const g = buildGraph(r);
		expect(r.persons.size).toBe(3);
		const siti = [...r.persons.values()].find((p) => p.givenName === 'Siti')!;
		expect(g.familyAsChild.get(siti.id)?.[0].partnerIds.length).toBe(2);
	});
});
