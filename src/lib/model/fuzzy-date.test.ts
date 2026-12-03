import { describe, expect, it } from 'vitest';
import { formatFuzzyDate, parseFuzzyDate, sortKey, yearsBetween } from './fuzzy-date';

describe('parseFuzzyDate', () => {
	it.each([
		['1945', { y: 1945, qualifier: 'exact' }],
		['Mei 1945', { y: 1945, m: 5, qualifier: 'exact' }],
		['17 Agustus 1945', { y: 1945, m: 8, d: 17, qualifier: 'exact' }],
		['17-08-1945', { y: 1945, m: 8, d: 17, qualifier: 'exact' }],
		['17/8/1945', { y: 1945, m: 8, d: 17, qualifier: 'exact' }],
		['1945-08-17', { y: 1945, m: 8, d: 17, qualifier: 'exact' }],
		['sekitar 1950', { y: 1950, qualifier: 'about' }],
		['± 1950', { y: 1950, qualifier: 'about' }],
		['1950?', { y: 1950, qualifier: 'about' }],
		['sebelum 1900', { y: 1900, qualifier: 'before' }],
		['setelah Des 1960', { y: 1960, m: 12, qualifier: 'after' }],
		['tahun 1930', { y: 1930, qualifier: 'exact' }],
		['August 17, 1945', { y: 1945, m: 8, d: 17, qualifier: 'exact' }]
	])('%s', (input, expected) => {
		expect(parseFuzzyDate(input)).toMatchObject(expected);
	});

	it('parses ranges', () => {
		expect(parseFuzzyDate('antara 1940 dan 1945')).toMatchObject({ y: 1940, y2: 1945, qualifier: 'between' });
		expect(parseFuzzyDate('1940-1945')).toMatchObject({ y: 1940, y2: 1945, qualifier: 'between' });
	});

	it('rejects invalid input', () => {
		expect(parseFuzzyDate('31 Februari 1945')).toBeNull();
		expect(parseFuzzyDate('kemarin')).toBeNull();
		expect(parseFuzzyDate('')).toBeNull();
	});
});

describe('format & compare', () => {
	it('formats in Indonesian and English', () => {
		expect(formatFuzzyDate({ y: 1945, m: 8, d: 17 })).toBe('17 Agustus 1945');
		expect(formatFuzzyDate({ y: 1950, qualifier: 'about' })).toBe('sekitar 1950');
		expect(formatFuzzyDate({ y: 1940, qualifier: 'between', y2: 1945 }, 'en')).toBe('between 1940 and 1945');
	});
	it('sorts unknown last', () => {
		expect(sortKey({ y: 1900 })).toBeLessThan(sortKey(undefined));
	});
	it('computes age', () => {
		expect(yearsBetween({ y: 1945, m: 8, d: 17 }, { y: 2025, m: 8, d: 16 })).toBe(79);
		expect(yearsBetween({ y: 1945 }, { y: 2025 })).toBe(80);
	});
});
