import { getLocale, setLocale } from '#lib/paraglide/runtime.js';

export type AppLocale = 'id' | 'en';

class LocaleStore {
	version = $state(0);

	get current(): AppLocale {
		void this.version;
		return getLocale() === 'en' ? 'en' : 'id';
	}

	set(lang: AppLocale) {
		if (lang === getLocale()) return;
		setLocale(lang, { reload: false });
		if (typeof document !== 'undefined') document.documentElement.lang = lang;
		this.version += 1;
	}
}

export const appLocale = new LocaleStore();
