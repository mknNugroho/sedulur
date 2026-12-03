import { describe, expect, it } from 'vitest';
import { sampleGraph } from '#lib/test-fixtures.js';
import { kinshipTerm, relate } from './kinship';

const g = sampleGraph();
const t = (b: string, v: Parameters<typeof kinshipTerm>[3] = 'id') => kinshipTerm(g, 'ego', b, v);

describe('kinship', () => {
	it('blood relations', () => {
		expect(t('ayah')).toBe('ayah');
		expect(t('kakek')).toBe('kakek');
		expect(t('adik')).toBe('adik perempuan');
		expect(t('cucu')).toBe('cucu');
		expect(t('sepupu')).toBe('sepupu');
	});
	it('javanese uncle depends on age vs parent', () => {
		expect(t('paman', 'jv')).toBe('pakdhe');
		expect(t('tante', 'jv')).toBe('budhe');
		expect(t('paman', 'su')).toBe('uwa');
	});
	it('affinal', () => {
		expect(t('istri')).toBe('istri');
		expect(t('menantu')).toBe('menantu');
		expect(t('mertua')).toBe('mertua');
		expect(t('mertua', 'jv')).toBe('maratuwa');
		expect(t('menantu', 'bt')).toBe('parumaen');
	});
	it('batak terms', () => {
		expect(t('paman', 'bt')).toBe('amang tua');
		expect(kinshipTerm(g, 'adik', 'ego', 'bt')).toBe('ito');
	});
	it('path is reported', () => {
		const r = relate(g, 'ego', 'sepupu');
		expect(r.type).toBe('blood');
		if (r.type === 'blood') {
			expect(r.up).toBe(2);
			expect(r.down).toBe(2);
		}
	});
});
