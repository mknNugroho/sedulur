import { ulid } from 'ulid';
import { emptyTreeData, type TreeData } from '#lib/model/graph.js';
import { parseFuzzyDate } from '#lib/model/fuzzy-date.js';
import type { Family, Person, Place } from '#lib/model/types.js';

export const CSV_HEADERS = [
	'id',
	'nama_depan',
	'nama_belakang',
	'panggilan',
	'jenis_kelamin',
	'tanggal_lahir',
	'tempat_lahir',
	'tanggal_wafat',
	'tempat_makam',
	'id_ayah',
	'id_ibu',
	'id_pasangan',
	'catatan'
] as const;

export const CSV_TEMPLATE =
	CSV_HEADERS.join(',') +
	'\n1,Umar,,Mbah Umar,L,sekitar 1920,Kudus,1990,Kudus,,,2,\n2,Aminah,,,P,1925,,,,,,1,\n3,Siti,Aminah,,P,12 Mei 1950,Kudus,,,1,2,,Anak pertama\n';

export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	const s = text.replace(/^﻿/, '');
	const delim = (s.split('\n')[0].match(/;/g)?.length ?? 0) > (s.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
	for (let i = 0; i < s.length; i++) {
		const ch = s[i];
		if (quoted) {
			if (ch === '"' && s[i + 1] === '"') {
				cell += '"';
				i++;
			} else if (ch === '"') quoted = false;
			else cell += ch;
		} else if (ch === '"') quoted = true;
		else if (ch === delim) {
			row.push(cell);
			cell = '';
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && s[i + 1] === '\n') i++;
			row.push(cell);
			if (row.some((c) => c.trim())) rows.push(row);
			row = [];
			cell = '';
		} else cell += ch;
	}
	row.push(cell);
	if (row.some((c) => c.trim())) rows.push(row);
	return rows;
}

export function importCsv(text: string): TreeData & { warnings: string[] } {
	const rows = parseCsv(text);
	const data = emptyTreeData();
	const warnings: string[] = [];
	if (!rows.length) return { ...data, warnings: ['File kosong'] };
	const header = rows[0].map((h) => h.trim().toLowerCase());
	const col = (r: string[], name: (typeof CSV_HEADERS)[number]) => {
		const i = header.indexOf(name);
		return i >= 0 ? (r[i] ?? '').trim() : '';
	};
	const idOf = new Map<string, string>();
	const places = new Map<string, Place>();
	const placeId = (name: string, kind: Place['kind']) => {
		if (!name) return undefined;
		const key = name.toLowerCase();
		let p = places.get(key);
		if (!p) {
			p = { id: ulid(), name, kind };
			places.set(key, p);
			data.places.set(p.id, p);
		}
		return p.id;
	};

	const body = rows.slice(1);
	body.forEach((r, i) => {
		const key = col(r, 'id') || `row${i + 2}`;
		idOf.set(key, ulid());
	});

	const parentLinks: { child: string; father?: string; mother?: string }[] = [];
	const spouseLinks: [string, string][] = [];
	body.forEach((r, i) => {
		const key = col(r, 'id') || `row${i + 2}`;
		const given = col(r, 'nama_depan');
		if (!given) {
			warnings.push(`Baris ${i + 2}: nama_depan kosong, dilewati`);
			return;
		}
		const sexRaw = col(r, 'jenis_kelamin').toUpperCase();
		const death = col(r, 'tanggal_wafat');
		const grave = col(r, 'tempat_makam');
		const p: Person = {
			id: idOf.get(key)!,
			givenName: given,
			sex: ['L', 'M', 'LAKI-LAKI', 'PRIA'].includes(sexRaw) ? 'M' : ['P', 'F', 'PEREMPUAN', 'WANITA'].includes(sexRaw) ? 'F' : 'U',
			living: !death && !grave,
			privacy: 'family'
		};
		const surname = col(r, 'nama_belakang');
		if (surname) p.surname = surname;
		const nick = col(r, 'panggilan');
		if (nick) p.nickname = nick.split(/[;|]/).map((s) => s.trim()).filter(Boolean);
		const bd = parseFuzzyDate(col(r, 'tanggal_lahir'));
		const bp = placeId(col(r, 'tempat_lahir'), 'birthplace');
		if (bd || bp) p.birth = { ...(bd ? { date: bd } : {}), ...(bp ? { placeId: bp } : {}) };
		if (col(r, 'tanggal_lahir') && !bd) warnings.push(`Baris ${i + 2}: tanggal lahir "${col(r, 'tanggal_lahir')}" tidak dikenali`);
		const dd = parseFuzzyDate(death);
		const gp = placeId(grave, 'grave');
		if (dd || gp) p.death = { ...(dd ? { date: dd } : {}), ...(gp ? { burialPlaceId: gp } : {}) };
		const note = col(r, 'catatan');
		if (note) p.bio = note;
		data.persons.set(p.id, p);
		const father = idOf.get(col(r, 'id_ayah'));
		const mother = idOf.get(col(r, 'id_ibu'));
		if (father || mother) parentLinks.push({ child: p.id, father, mother });
		for (const s of col(r, 'id_pasangan').split(/[;|]/).map((x) => x.trim()).filter(Boolean)) {
			const sid = idOf.get(s);
			if (sid) spouseLinks.push([p.id, sid]);
		}
	});

	const famKey = (a?: string, b?: string) => [a ?? '', b ?? ''].sort().join('|');
	const families = new Map<string, Family>();
	const ensure = (a?: string, b?: string) => {
		const k = famKey(a, b);
		let f = families.get(k);
		if (!f) {
			f = { id: ulid(), partnerIds: [a, b].filter((x): x is string => !!x), kind: a && b ? 'married' : 'unknown', children: [] };
			families.set(k, f);
		}
		return f;
	};
	for (const [a, b] of spouseLinks) ensure(a, b);
	for (const l of parentLinks) {
		const f = ensure(l.father, l.mother);
		if (!f.children.some((c) => c.personId === l.child)) f.children.push({ personId: l.child, relation: 'biological', order: f.children.length + 1 });
	}
	for (const f of families.values()) data.families.set(f.id, f);
	return { ...data, warnings };
}
