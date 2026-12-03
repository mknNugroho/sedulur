import type { Person } from './types';

export function fullName(p: Pick<Person, 'givenName' | 'surname'> | undefined | null): string {
	if (!p) return '';
	return [p.givenName, p.surname].filter(Boolean).join(' ').trim();
}

export function initials(p: Pick<Person, 'givenName' | 'surname'> | undefined | null): string {
	const parts = fullName(p).split(/\s+/).filter(Boolean);
	if (!parts.length) return '?';
	const first = parts[0][0] ?? '';
	const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
	return (first + last).toUpperCase();
}

// Titles and honorifics that people add or drop freely; matching should ignore them.
export const HONORIFICS = new Set([
	'h', 'hj', 'haji', 'hajjah', 'hajah', 'kh', 'kyai', 'kiai', 'kiyai', 'nyai', 'ny',
	'raden', 'rd', 'r', 'rr', 'rm', 'rara', 'roro', 'mas', 'mbak', 'mbah', 'eyang',
	'pak', 'bu', 'ibu', 'bapak', 'bpk', 'sdr', 'sdri', 'tn', 'nn', 'alm', 'almh', 'almarhum', 'almarhumah',
	'dr', 'drs', 'dra', 'ir', 'prof', 'st', 'sh', 'se', 'spd', 'mpd', 'mm', 'mt', 'msi',
	'ust', 'ustadz', 'ustaz', 'ustadzah', 'ustazah', 'gus', 'ning', 'habib', 'syarifah', 'sayyid',
	'tengku', 'teuku', 'cut', 'datuk', 'dt', 'sutan', 'st', 'andi', 'daeng', 'puang', 'ompu', 'ompung'
]);

const NAME_EQUIV: Record<string, string> = {
	m: 'muhammad', mh: 'muhammad', moh: 'muhammad', mhd: 'muhammad', muh: 'muhammad', moch: 'muhammad',
	mochammad: 'muhammad', mohammad: 'muhammad', mohamad: 'muhammad', muhamad: 'muhammad',
	muhammed: 'muhammad', mochamad: 'muhammad', muchammad: 'muhammad', muchamad: 'muhammad',
	abd: 'abdul', abdoel: 'abdul',
	achmad: 'ahmad', akhmad: 'ahmad', ahmat: 'ahmad', achmat: 'ahmad',
	siti: 'siti', sitti: 'siti'
};

export function stripDiacritics(s: string): string {
	return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Old (pre-1972) Indonesian spelling mapped to EYD so "Soekarno" finds "Sukarno".
export function normalizeSpelling(s: string): string {
	return s
		.replace(/oe/g, 'u')
		.replace(/dj/g, 'j')
		.replace(/tj/g, 'c')
		.replace(/sj/g, 'sy')
		.replace(/nj/g, 'ny')
		.replace(/ch/g, 'kh');
}

export function normalizeTerm(term: string): string | null {
	let t = stripDiacritics(term.toLowerCase()).replace(/[^a-z0-9]/g, '');
	if (!t) return null;
	if (HONORIFICS.has(t)) return null;
	t = NAME_EQUIV[t] ?? t;
	t = normalizeSpelling(t);
	return NAME_EQUIV[t] ?? t;
}

export function normalizeName(s: string): string {
	return s
		.split(/[\s.,'’\-/]+/)
		.map((t) => normalizeTerm(t))
		.filter(Boolean)
		.join(' ');
}
