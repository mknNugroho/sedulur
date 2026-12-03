import type { FuzzyDate, Qualifier } from './types';

const MONTHS: Record<string, number> = {
	januari: 1, january: 1, jan: 1,
	februari: 2, pebruari: 2, february: 2, feb: 2, peb: 2,
	maret: 3, march: 3, mar: 3,
	april: 4, apr: 4,
	mei: 5, may: 5,
	juni: 6, june: 6, jun: 6,
	juli: 7, july: 7, jul: 7,
	agustus: 8, august: 8, agu: 8, agt: 8, ags: 8, aug: 8,
	september: 9, sept: 9, sep: 9,
	oktober: 10, october: 10, okt: 10, oct: 10,
	november: 11, nopember: 11, nov: 11, nop: 11,
	desember: 12, december: 12, des: 12, dec: 12
};

export const MONTH_NAMES = {
	id: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
	en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

const QUALIFIER_PREFIX: [RegExp, Qualifier][] = [
	[/^(sekitar|kira-kira|kira2|kurang lebih|kurleb|kl\.?|±|~|abt\.?|about|circa|ca\.?|c\.|approx\.?)\s*/i, 'about'],
	[/^(sebelum|sblm|before|bef\.?)\s+/i, 'before'],
	[/^(setelah|sesudah|stlh|after|aft\.?)\s+/i, 'after']
];

type Ymd = { y?: number; m?: number; d?: number };

function validDay(y: number | undefined, m: number | undefined, d: number | undefined): boolean {
	if (d === undefined) return true;
	if (d < 1 || d > 31) return false;
	if (m === undefined) return false;
	const max = new Date(Date.UTC(y ?? 2000, m, 0)).getUTCDate();
	return d <= max;
}

function parseSingle(raw: string): Ymd | null {
	const s = raw.trim().toLowerCase().replace(/[,.]+$/, '').replace(/\s+/g, ' ');
	if (!s) return null;

	let m = s.match(/^(\d{4})$/);
	if (m) return { y: +m[1] };

	m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/);
	if (m) {
		const r = { y: +m[1], m: +m[2], d: m[3] ? +m[3] : undefined };
		return r.m >= 1 && r.m <= 12 && validDay(r.y, r.m, r.d) ? r : null;
	}

	m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
	if (m) {
		const r = { d: +m[1], m: +m[2], y: +m[3] };
		return r.m >= 1 && r.m <= 12 && validDay(r.y, r.m, r.d) ? r : null;
	}

	m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
	if (m) {
		const r = { m: +m[1], y: +m[2] };
		return r.m >= 1 && r.m <= 12 ? r : null;
	}

	m = s.match(/^(?:(\d{1,2})\s*)?([a-z]+)\.?\s*(\d{4})?$/);
	if (m && MONTHS[m[2]] !== undefined) {
		const r = { d: m[1] ? +m[1] : undefined, m: MONTHS[m[2]], y: m[3] ? +m[3] : undefined };
		return validDay(r.y, r.m, r.d) ? r : null;
	}

	m = s.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s*(\d{4})$/);
	if (m && MONTHS[m[1]] !== undefined) {
		const r = { m: MONTHS[m[1]], d: +m[2], y: +m[3] };
		return validDay(r.y, r.m, r.d) ? r : null;
	}

	return null;
}

export function parseFuzzyDate(input: string): FuzzyDate | null {
	const text = input.trim();
	if (!text) return null;
	let s = text;

	const between =
		s.match(/^(?:antara|between|bet\.?)\s+(.+?)\s+(?:dan|and|-|s\/d|sampai)\s+(.+)$/i) ??
		s.match(/^(\d{4})\s*(?:-|–|s\/d|sampai)\s*(\d{4})$/);
	if (between) {
		const a = parseSingle(between[1]);
		const b = parseSingle(between[2]);
		if (!a || !b) return null;
		return { ...a, qualifier: 'between', y2: b.y, m2: b.m, d2: b.d, text };
	}

	let qualifier: Qualifier = 'exact';
	for (const [re, q] of QUALIFIER_PREFIX) {
		if (re.test(s)) {
			qualifier = q;
			s = s.replace(re, '');
			break;
		}
	}
	if (/^(th\.?|thn\.?|tahun)\s+/i.test(s)) s = s.replace(/^(th\.?|thn\.?|tahun)\s+/i, '');
	if (/\?$/.test(s)) {
		qualifier = 'about';
		s = s.slice(0, -1);
	}

	const one = parseSingle(s);
	if (!one) return null;
	return { ...one, qualifier, text };
}

function strip(d: FuzzyDate): FuzzyDate {
	const out: FuzzyDate = {};
	for (const [k, v] of Object.entries(d)) if (v !== undefined && v !== null && v !== '') (out as Record<string, unknown>)[k] = v;
	return out;
}

export function cleanFuzzyDate(d: FuzzyDate | null | undefined): FuzzyDate | undefined {
	if (!d) return undefined;
	const c = strip(d);
	return c.y || c.m || c.d ? c : undefined;
}

function fmtYmd(y: number | undefined, m: number | undefined, d: number | undefined, locale: 'id' | 'en'): string {
	const names = MONTH_NAMES[locale];
	const parts: string[] = [];
	if (locale === 'en' && m && d && y) return `${d} ${names[m - 1]} ${y}`;
	if (d) parts.push(String(d));
	if (m) parts.push(names[m - 1]);
	if (y) parts.push(String(y));
	return parts.join(' ');
}

const QUAL_LABEL = {
	id: { about: 'sekitar', before: 'sebelum', after: 'setelah', between: 'antara', and: 'dan' },
	en: { about: 'about', before: 'before', after: 'after', between: 'between', and: 'and' }
};

export function formatFuzzyDate(d: FuzzyDate | undefined | null, locale: 'id' | 'en' = 'id'): string {
	if (!d || (!d.y && !d.m && !d.d)) return '';
	const base = fmtYmd(d.y, d.m, d.d, locale);
	const q = QUAL_LABEL[locale];
	switch (d.qualifier) {
		case 'about':
			return `${q.about} ${base}`;
		case 'before':
			return `${q.before} ${base}`;
		case 'after':
			return `${q.after} ${base}`;
		case 'between':
			return `${q.between} ${base} ${q.and} ${fmtYmd(d.y2, d.m2, d.d2, locale)}`;
		default:
			return base;
	}
}

export function formatYear(d: FuzzyDate | undefined | null): string {
	if (!d?.y) return '';
	return d.qualifier && d.qualifier !== 'exact' ? `±${d.y}` : String(d.y);
}

export function sortKey(d: FuzzyDate | undefined | null): number {
	if (!d?.y) return Number.POSITIVE_INFINITY;
	return d.y * 10000 + (d.m ?? 0) * 100 + (d.d ?? 0);
}

export function isComplete(d: FuzzyDate | undefined | null): d is FuzzyDate & { y: number; m: number; d: number } {
	return !!(d?.y && d.m && d.d && (!d.qualifier || d.qualifier === 'exact'));
}

export function toDate(d: FuzzyDate | undefined | null): Date | null {
	if (!isComplete(d)) return null;
	return new Date(Date.UTC(d.y, d.m - 1, d.d));
}

export function yearsBetween(from: FuzzyDate | undefined | null, to: FuzzyDate | Date | undefined | null): number | null {
	if (!from?.y) return null;
	let ty: number, tm: number | undefined, td: number | undefined;
	if (to instanceof Date) {
		ty = to.getFullYear();
		tm = to.getMonth() + 1;
		td = to.getDate();
	} else if (to?.y) {
		ty = to.y;
		tm = to.m;
		td = to.d;
	} else return null;
	let age = ty - from.y;
	if (from.m && tm) {
		if (tm < from.m || (tm === from.m && from.d && td && td < from.d)) age -= 1;
	}
	return age >= 0 ? age : null;
}
