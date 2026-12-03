import { formatFuzzyDate, formatYear, yearsBetween } from '#lib/model/fuzzy-date.js';
import type { Graph } from '#lib/model/graph.js';
import type { Person, Place } from '#lib/model/types.js';
import { m } from '#lib/paraglide/messages.js';
import { loc } from '#lib/i18n.js';

export function lifeSpan(p: Person): string {
	const b = formatYear(p.birth?.date);
	const d = formatYear(p.death?.date);
	if (!b && !d) return '';
	if (p.living) return b ? `${b}` : '';
	return `${b || '?'} – ${d || '?'}`;
}

export function deceasedLabel(sex: Person['sex']): string {
	return sex === 'F' ? m.deceased_short_f() : m.deceased_short();
}

export function fmtDate(d: Parameters<typeof formatFuzzyDate>[0]): string {
	return formatFuzzyDate(d, loc());
}

export function age(p: Person): number | null {
	if (!p.birth?.date) return null;
	if (p.living) return yearsBetween(p.birth.date, new Date());
	return p.death?.date ? yearsBetween(p.birth.date, p.death.date) : null;
}

export function placeLabel(pl: Place | undefined): string {
	if (!pl) return '';
	const a = pl.adminArea ?? {};
	const extra = [a.regency, a.province].filter((x) => x && x !== pl.name);
	return extra.length ? `${pl.name}, ${extra.join(', ')}` : pl.name;
}

export function placeName(g: Graph, id: string | undefined): string {
	return id ? placeLabel(g.places.get(id)) : '';
}

export function sexLabel(s: Person['sex']): string {
	return s === 'M' ? m.sex_male() : s === 'F' ? m.sex_female() : m.sex_unknown();
}

export function placeKindLabel(k: Place['kind']): string {
	return {
		home: m.place_home(),
		birthplace: m.place_birthplace(),
		grave: m.place_grave(),
		school: m.place_school(),
		work: m.place_work(),
		mosque: m.place_mosque(),
		other: m.place_other()
	}[k];
}

export const PLACE_KINDS: Place['kind'][] = ['home', 'birthplace', 'grave', 'school', 'work', 'mosque', 'other'];

export function relativeTime(ms: number | null | undefined): string {
	if (!ms) return m.never();
	const diff = Math.round((Date.now() - ms) / 1000);
	const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' });
	if (diff < 60) return rtf.format(-diff, 'second');
	if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
	if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
	return rtf.format(-Math.round(diff / 86400), 'day');
}
