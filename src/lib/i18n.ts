import { getLocale } from '#lib/paraglide/runtime.js';

export type Loc = 'id' | 'en';

export function loc(): Loc {
	return getLocale() === 'en' ? 'en' : 'id';
}
