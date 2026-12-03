import type { FuzzyDate } from '#lib/model/types.js';
import { isComplete } from '#lib/model/fuzzy-date.js';

const DAY_MS = 86_400_000;

export const DAY_NAMES = {
	id: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
	en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
};
export const PASARAN = ['Legi', 'Pahing', 'Pon', 'Wage', 'Kliwon'] as const;
const DAY_NEPTU = [5, 4, 3, 7, 8, 6, 9];
const PASARAN_NEPTU = [5, 9, 7, 4, 8];

export const HIJRI_MONTHS = {
	id: ['Muharam', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir', 'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah'],
	en: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Awwal', 'Jumada al-Thani', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah']
};
export const JAVANESE_MONTHS = ['Sura', 'Sapar', 'Mulud', 'Bakda Mulud', 'Jumadilawal', 'Jumadilakir', 'Rejeb', 'Ruwah', 'Pasa', 'Sawal', 'Sela', 'Besar'];

export function utcDate(y: number, m: number, d: number): Date {
	return new Date(Date.UTC(y, m - 1, d));
}

export function fuzzyToUtc(d: FuzzyDate | undefined | null): Date | null {
	return isComplete(d) ? utcDate(d.y, d.m, d.d) : null;
}

export function todayUtc(now = new Date()): Date {
	return utcDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(date: Date, n: number): Date {
	return new Date(date.getTime() + n * DAY_MS);
}

export function daysBetween(a: Date, b: Date): number {
	return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function dayNumber(date: Date): number {
	return Math.floor(date.getTime() / DAY_MS);
}

// 17 Aug 1945 (Proclamation day) fell on Jumat Legi; pasaran cycles every 5 days.
const PASARAN_ANCHOR = dayNumber(utcDate(1945, 8, 17));

export type Weton = { day: number; pasaran: number; neptu: number; dayName: string; pasaranName: string; label: string };

export function weton(date: Date, locale: 'id' | 'en' = 'id'): Weton {
	const day = date.getUTCDay();
	const pasaran = (((dayNumber(date) - PASARAN_ANCHOR) % 5) + 5) % 5;
	const dayName = DAY_NAMES[locale][day];
	const pasaranName = PASARAN[pasaran];
	return { day, pasaran, neptu: DAY_NEPTU[day] + PASARAN_NEPTU[pasaran], dayName, pasaranName, label: `${dayName} ${pasaranName}` };
}

export function nextWeton(birth: Date, from: Date): Date {
	const diff = daysBetween(birth, from);
	const rem = ((diff % 35) + 35) % 35;
	return rem === 0 ? from : addDays(from, 35 - rem);
}

let hijriFmt: Intl.DateTimeFormat | null = null;

function hijriFormatter(): Intl.DateTimeFormat {
	if (hijriFmt) return hijriFmt;
	for (const cal of ['islamic-umalqura', 'islamic-civil', 'islamic']) {
		try {
			const f = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
			if (f.resolvedOptions().calendar.startsWith('islamic')) {
				hijriFmt = f;
				return f;
			}
		} catch {
			// try the next calendar
		}
	}
	throw new Error('Hijri calendar not supported');
}

export type HijriDate = { y: number; m: number; d: number };

export function toHijri(date: Date): HijriDate {
	const parts = hijriFormatter().formatToParts(date);
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value.replace(/\D/g, ''));
	return { y: get('year'), m: get('month'), d: get('day') };
}

export function formatHijri(date: Date, locale: 'id' | 'en' = 'id'): string {
	const h = toHijri(date);
	return `${h.d} ${HIJRI_MONTHS[locale][h.m - 1]} ${h.y} H`;
}

// The Javanese (Sultan Agung) calendar follows Hijri months; the year is offset by 512.
// Its own windu arithmetic can differ from Umm al-Qura by a day, so this is approximate.
export function toJavanese(date: Date): { y: number; m: number; d: number; monthName: string } {
	const h = toHijri(date);
	return { y: h.y + 512, m: h.m, d: h.d, monthName: JAVANESE_MONTHS[h.m - 1] };
}

export function formatJavanese(date: Date, locale: 'id' | 'en' = 'id'): string {
	const w = weton(date, locale);
	const j = toJavanese(date);
	return `${w.label}, ${j.d} ${j.monthName} ${j.y} J`;
}

export function nextHijriAnniversary(date: Date, from: Date): Date {
	const target = toHijri(date);
	let cursor = from;
	for (let i = 0; i < 400; i++) {
		const h = toHijri(cursor);
		if (h.m === target.m && (h.d === target.d || (target.d === 30 && h.d === 29 && toHijri(addDays(cursor, 1)).d === 1))) return cursor;
		cursor = addDays(cursor, 1);
	}
	return cursor;
}

export function nextGregorianAnniversary(month: number, day: number, from: Date): Date {
	let y = from.getUTCFullYear();
	for (let i = 0; i < 9; i++) {
		const d = month === 2 && day === 29 && !isLeap(y) ? utcDate(y, 3, 1) : utcDate(y, month, day);
		if (d.getTime() >= from.getTime()) return d;
		y++;
	}
	return utcDate(y, month, day);
}

function isLeap(y: number) {
	return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

// Javanese commemorations count the day of death as day one.
export const SELAMATAN = [
	{ key: 'nelung', days: 3, id: '3 hari (nelung dina)', en: '3rd day' },
	{ key: 'mitung', days: 7, id: '7 hari (mitung dina)', en: '7th day' },
	{ key: 'matang', days: 40, id: '40 hari (matang puluh)', en: '40th day' },
	{ key: 'nyatus', days: 100, id: '100 hari (nyatus)', en: '100th day' },
	{ key: 'nyewu', days: 1000, id: '1000 hari (nyewu)', en: '1000th day' }
] as const;

export function selamatanDates(death: Date): { key: string; date: Date; label: { id: string; en: string } }[] {
	const list: { key: string; date: Date; label: { id: string; en: string } }[] = SELAMATAN.map((s) => ({ key: s.key, date: addDays(death, s.days - 1), label: { id: s.id, en: s.en } }));
	const h = toHijri(death);
	for (const [n, key, id, en] of [
		[1, 'pendhak1', 'Mendhak pisan (1 tahun)', '1st year'],
		[2, 'pendhak2', 'Mendhak pindho (2 tahun)', '2nd year']
	] as const) {
		const start = addDays(death, 354 * n - 15);
		let cursor = start;
		for (let i = 0; i < 40; i++) {
			const c = toHijri(cursor);
			if (c.m === h.m && c.d === h.d) break;
			cursor = addDays(cursor, 1);
		}
		list.push({ key, date: cursor, label: { id, en } });
	}
	return list.sort((a, b) => a.date.getTime() - b.date.getTime());
}
