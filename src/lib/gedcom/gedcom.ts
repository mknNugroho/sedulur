import { ulid } from 'ulid';
import type { Graph, TreeData } from '#lib/model/graph.js';
import { emptyTreeData } from '#lib/model/graph.js';
import type { Family, FuzzyDate, LifeEvent, Person, Place } from '#lib/model/types.js';

type Line = { level: number; xref?: string; tag: string; value: string };
type Node = Line & { children: Node[] };

function parseLines(text: string): Line[] {
	const out: Line[] = [];
	for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
		const line = raw.trim();
		if (!line) continue;
		const m = /^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/.exec(line);
		if (!m) continue;
		out.push({ level: +m[1], xref: m[2], tag: m[3].toUpperCase(), value: m[4] ?? '' });
	}
	return out;
}

function buildTree(lines: Line[]): Node[] {
	const roots: Node[] = [];
	const stack: Node[] = [];
	for (const l of lines) {
		const node: Node = { ...l, children: [] };
		while (stack.length && stack[stack.length - 1].level >= l.level) stack.pop();
		if (l.tag === 'CONT' || l.tag === 'CONC') {
			const parent = stack[stack.length - 1];
			if (parent) parent.value += (l.tag === 'CONT' ? '\n' : '') + l.value;
			continue;
		}
		if (stack.length) stack[stack.length - 1].children.push(node);
		else roots.push(node);
		stack.push(node);
	}
	return roots;
}

const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function parseGedDate(v: string): FuzzyDate | undefined {
	const s = v.trim().toUpperCase().replace(/^@#D[A-Z ]+@\s*/, '');
	if (!s) return undefined;
	const one = (t: string): { y?: number; m?: number; d?: number } | null => {
		const m = /^(?:(\d{1,2})\s+)?(?:([A-Z]{3})\s+)?(\d{3,4})$/.exec(t.trim());
		if (!m) return null;
		const mi = m[2] ? MONTH.indexOf(m[2]) + 1 : undefined;
		return { d: m[1] ? +m[1] : undefined, m: mi || undefined, y: +m[3] };
	};
	let m = /^(?:BET|FROM)\s+(.+?)\s+(?:AND|TO)\s+(.+)$/.exec(s);
	if (m) {
		const a = one(m[1]);
		const b = one(m[2]);
		if (a && b) return { ...a, qualifier: 'between', y2: b.y, m2: b.m, d2: b.d };
	}
	m = /^(ABT|CAL|EST|BEF|AFT|FROM|TO)\s+(.+)$/.exec(s);
	if (m) {
		const a = one(m[2]);
		if (!a) return { text: v };
		const q = m[1] === 'BEF' || m[1] === 'TO' ? 'before' : m[1] === 'AFT' || m[1] === 'FROM' ? 'after' : 'about';
		return { ...a, qualifier: q };
	}
	const a = one(s);
	return a ? { ...a, qualifier: 'exact' } : { text: v };
}

function strip(o: Record<string, unknown>) {
	for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
	return o;
}

function gedDate(d: FuzzyDate | undefined): string | null {
	if (!d?.y) return null;
	const one = (y?: number, m?: number, dd?: number) => [dd, m ? MONTH[m - 1] : undefined, y].filter(Boolean).join(' ');
	const base = one(d.y, d.m, d.d);
	switch (d.qualifier) {
		case 'about':
			return `ABT ${base}`;
		case 'before':
			return `BEF ${base}`;
		case 'after':
			return `AFT ${base}`;
		case 'between':
			return `BET ${base} AND ${one(d.y2, d.m2, d.d2)}`;
		default:
			return base;
	}
}

export type ImportResult = TreeData & { warnings: string[] };

export function importGedcom(text: string): ImportResult {
	const roots = buildTree(parseLines(text));
	const data = emptyTreeData();
	const warnings: string[] = [];
	const idOf = new Map<string, string>();
	const placeByName = new Map<string, Place>();
	const id = (xref: string) => idOf.get(xref) ?? idOf.set(xref, ulid()).get(xref)!;
	const child = (n: Node, tag: string) => n.children.find((c) => c.tag === tag);
	const childrenTag = (n: Node, tag: string) => n.children.filter((c) => c.tag === tag);

	const place = (n: Node | undefined, kind: Place['kind']): string | undefined => {
		const plac = n && child(n, 'PLAC');
		if (!plac?.value) return undefined;
		const name = plac.value.trim();
		let p = placeByName.get(name.toLowerCase());
		if (!p) {
			const parts = name.split(',').map((s) => s.trim()).filter(Boolean);
			p = { id: ulid(), name: parts[0] ?? name, address: name, kind };
			if (parts.length > 1) p.adminArea = strip({ village: parts.length > 3 ? parts[0] : undefined, district: parts.at(-3), regency: parts.at(-2), province: parts.at(-1) }) as Place['adminArea'];
			const map = child(plac, 'MAP');
			if (map) {
				const lat = parseCoord(child(map, 'LATI')?.value);
				const lng = parseCoord(child(map, 'LONG')?.value);
				if (lat !== undefined && lng !== undefined) {
					p.lat = lat;
					p.lng = lng;
				}
			}
			placeByName.set(name.toLowerCase(), p);
			data.places.set(p.id, p);
		}
		return p.id;
	};

	for (const n of roots) {
		if (n.tag === 'INDI' && n.xref) {
			const nameNode = child(n, 'NAME');
			const raw = nameNode?.value ?? '';
			const sm = /^(.*?)\/(.*?)\/(.*)$/.exec(raw);
			const given = (child(nameNode ?? n, 'GIVN')?.value ?? (sm ? `${sm[1]} ${sm[3]}` : raw)).trim().replace(/\s+/g, ' ');
			const surname = (child(nameNode ?? n, 'SURN')?.value ?? sm?.[2] ?? '').trim();
			const sexV = child(n, 'SEX')?.value?.toUpperCase();
			const birt = child(n, 'BIRT') ?? child(n, 'CHR');
			const deat = child(n, 'DEAT');
			const buri = child(n, 'BURI');
			const nick = [...childrenTag(n, 'NICK'), ...(nameNode ? childrenTag(nameNode, 'NICK') : [])].map((x) => x.value).filter(Boolean);
			const notes = childrenTag(n, 'NOTE').map((x) => x.value).filter((v) => v && !v.startsWith('@'));
			const p: Person = {
				id: id(n.xref),
				givenName: given || '(tanpa nama)',
				surname: surname || undefined,
				nickname: nick.length ? nick : undefined,
				sex: sexV === 'M' ? 'M' : sexV === 'F' ? 'F' : 'U',
				living: !deat && !buri,
				privacy: 'family'
			};
			if (birt) p.birth = strip({ date: parseGedDate(child(birt, 'DATE')?.value ?? ''), placeId: place(birt, 'birthplace') }) as Person['birth'];
			if (deat || buri) {
				p.death = strip({
					date: deat ? parseGedDate(child(deat, 'DATE')?.value ?? '') : undefined,
					placeId: place(deat, 'other'),
					burialPlaceId: place(buri, 'grave')
				}) as Person['death'];
			}
			if (notes.length) p.bio = notes.join('\n\n');
			strip(p as unknown as Record<string, unknown>);
			data.persons.set(p.id, p);

			for (const ev of n.children.filter((c) => ['EDUC', 'OCCU', 'RESI', 'EMIG', 'IMMI', 'EVEN', 'RELI'].includes(c.tag))) {
				const type: LifeEvent['type'] = ev.tag === 'EDUC' ? 'education' : ev.tag === 'OCCU' ? 'work' : ev.tag === 'EMIG' || ev.tag === 'IMMI' || ev.tag === 'RESI' ? 'migration' : 'custom';
				const title = ev.value || child(ev, 'TYPE')?.value || ev.tag;
				const e: LifeEvent = { id: ulid(), type, title, personIds: [p.id] };
				const d = parseGedDate(child(ev, 'DATE')?.value ?? '');
				if (d) e.date = d;
				const pl = place(ev, ev.tag === 'RESI' ? 'home' : 'other');
				if (pl) e.placeId = pl;
				data.events.set(e.id, e);
			}
		}
	}

	for (const n of roots) {
		if (n.tag !== 'FAM' || !n.xref) continue;
		const partners = [child(n, 'HUSB')?.value, child(n, 'WIFE')?.value].filter((x): x is string => !!x).map((x) => idOf.get(x)).filter((x): x is string => !!x);
		const kids = childrenTag(n, 'CHIL')
			.map((c, i) => {
				const pid = idOf.get(c.value);
				if (!pid) return null;
				const pedi = child(c, 'PEDI')?.value?.toLowerCase();
				const relation = pedi === 'adopted' ? 'adopted' : pedi === 'foster' ? 'foster' : 'biological';
				return { personId: pid, relation, order: i + 1 } as Family['children'][number];
			})
			.filter((x): x is Family['children'][number] => !!x);
		const marr = child(n, 'MARR');
		const div = child(n, 'DIV');
		const f: Family = { id: id(n.xref), partnerIds: partners, kind: marr ? 'married' : 'unknown', children: kids };
		if (marr) f.marriage = strip({ date: parseGedDate(child(marr, 'DATE')?.value ?? ''), placeId: place(marr, 'other') }) as Family['marriage'];
		if (div) f.divorce = strip({ date: parseGedDate(child(div, 'DATE')?.value ?? '') }) as Family['divorce'];
		if (!partners.length && !kids.length) {
			warnings.push(`FAM ${n.xref} kosong, dilewati`);
			continue;
		}
		data.families.set(f.id, f);
	}

	if (!data.persons.size) warnings.push('Tidak ada data individu (INDI) yang terbaca.');
	return { ...data, warnings };
}

function parseCoord(v: string | undefined): number | undefined {
	if (!v) return undefined;
	const m = /^([NSEW])?\s*(-?\d+(?:\.\d+)?)$/i.exec(v.trim());
	if (!m) return undefined;
	const n = +m[2];
	return m[1] && /[SW]/i.test(m[1]) ? -n : n;
}

function esc(s: string): string[] {
	const lines = s.split(/\r?\n/);
	return lines;
}

export function exportGedcom(g: Graph, opts: { includePrivate?: boolean } = {}): string {
	const out: string[] = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '1 SOUR SEDULUR', '2 NAME Sedulur', '1 CHAR UTF-8'];
	const xref = new Map<string, string>();
	let pi = 0;
	let fi = 0;
	const persons = [...g.persons.values()].filter((p) => opts.includePrivate || p.privacy !== 'private');
	for (const p of persons) xref.set(p.id, `@I${++pi}@`);
	for (const f of g.families.values()) xref.set(f.id, `@F${++fi}@`);

	const text = (level: number, tag: string, value: string) => {
		const [first, ...rest] = esc(value);
		out.push(`${level} ${tag}${first ? ` ${first}` : ''}`);
		for (const r of rest) out.push(`${level + 1} CONT ${r}`);
	};
	const placeLines = (level: number, placeId: string | undefined) => {
		const pl = placeId ? g.places.get(placeId) : undefined;
		if (!pl) return;
		const a = pl.adminArea ?? {};
		const parts = [pl.name, a.village !== pl.name ? a.village : undefined, a.district, a.regency, a.province, a.country].filter(Boolean);
		out.push(`${level} PLAC ${parts.join(', ')}`);
		if (pl.lat !== undefined && pl.lng !== undefined) {
			out.push(`${level + 1} MAP`);
			out.push(`${level + 2} LATI ${pl.lat >= 0 ? 'N' : 'S'}${Math.abs(pl.lat).toFixed(6)}`);
			out.push(`${level + 2} LONG ${pl.lng >= 0 ? 'E' : 'W'}${Math.abs(pl.lng).toFixed(6)}`);
		}
	};
	const event = (tag: string, date: FuzzyDate | undefined, placeId: string | undefined, force = false) => {
		const d = gedDate(date);
		if (!d && !placeId && !force) return;
		out.push(`1 ${tag}${!d && !placeId ? ' Y' : ''}`);
		if (d) out.push(`2 DATE ${d}`);
		placeLines(2, placeId);
	};

	for (const p of persons) {
		out.push(`0 ${xref.get(p.id)} INDI`);
		out.push(`1 NAME ${p.givenName}${p.surname ? ` /${p.surname}/` : ''}`);
		out.push(`2 GIVN ${p.givenName}`);
		if (p.surname) out.push(`2 SURN ${p.surname}`);
		for (const n of p.nickname ?? []) out.push(`2 NICK ${n}`);
		out.push(`1 SEX ${p.sex === 'U' ? 'U' : p.sex}`);
		event('BIRT', p.birth?.date, p.birth?.placeId);
		if (!p.living) event('DEAT', p.death?.date, p.death?.placeId, true);
		if (p.death?.burialPlaceId) event('BURI', undefined, p.death.burialPlaceId);
		if (p.bio) text(1, 'NOTE', p.bio);
		for (const f of g.familiesAsPartner.get(p.id) ?? []) out.push(`1 FAMS ${xref.get(f.id)}`);
		for (const f of g.familyAsChild.get(p.id) ?? []) out.push(`1 FAMC ${xref.get(f.id)}`);
		for (const e of g.events.values()) {
			if (!e.personIds.includes(p.id)) continue;
			const tag = e.type === 'education' ? 'EDUC' : e.type === 'work' ? 'OCCU' : e.type === 'migration' ? 'RESI' : 'EVEN';
			out.push(`1 ${tag} ${e.title}`);
			if (tag === 'EVEN') out.push(`2 TYPE ${e.type}`);
			const d = gedDate(e.date);
			if (d) out.push(`2 DATE ${d}`);
			placeLines(2, e.placeId);
		}
	}
	for (const f of g.families.values()) {
		out.push(`0 ${xref.get(f.id)} FAM`);
		const partners = f.partnerIds.map((id) => g.persons.get(id)).filter((p): p is Person => !!p && xref.has(p.id));
		const husb = partners.find((p) => p.sex === 'M') ?? partners[0];
		const wife = partners.find((p) => p !== husb);
		if (husb) out.push(`1 HUSB ${xref.get(husb.id)}`);
		if (wife) out.push(`1 WIFE ${xref.get(wife.id)}`);
		if (f.kind === 'married' || f.marriage) event('MARR', f.marriage?.date, f.marriage?.placeId, true);
		if (f.divorce) event('DIV', f.divorce.date, undefined, true);
		for (const c of f.children) {
			if (!xref.has(c.personId)) continue;
			out.push(`1 CHIL ${xref.get(c.personId)}`);
		}
	}
	out.push('0 TRLR');
	return out.join('\n') + '\n';
}
