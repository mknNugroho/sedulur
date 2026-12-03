import { describe, expect, it } from 'vitest';
import { normalizeName } from './names';

describe('normalizeName', () => {
	it('maps old spelling and honorifics', () => {
		expect(normalizeName('H. Moch. Soekarno')).toBe('muhammad sukarno');
		expect(normalizeName('Djoko Tjahjono')).toBe('joko cahjono');
		expect(normalizeName('Raden Ayu Siti')).toBe('ayu siti');
	});
});
