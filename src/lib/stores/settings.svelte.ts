import type { Vocab } from '#lib/kinship/kinship.js';
import { getLocale } from '#lib/paraglide/runtime.js';

const KEY = 'sedulur.settings';

export type CardSubtitleMode = 'auto' | 'domicile' | 'birthplace' | 'none';

type Settings = {
	autoSync: boolean;
	photosWifiOnly: boolean;
	vocab?: Vocab;
	showHijri: boolean;
	showJavanese: boolean;
	cardSubtitle: CardSubtitleMode;
};

const DEFAULTS: Settings = { autoSync: true, photosWifiOnly: false, showHijri: true, showJavanese: true, cardSubtitle: 'auto' };

function load(): Settings {
	if (typeof localStorage === 'undefined') return DEFAULTS;
	try {
		return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
	} catch {
		return DEFAULTS;
	}
}

class SettingsStore {
	private s = $state<Settings>(load());

	get autoSync() {
		return this.s.autoSync;
	}
	set autoSync(v: boolean) {
		this.update({ autoSync: v });
	}
	get photosWifiOnly() {
		return this.s.photosWifiOnly;
	}
	set photosWifiOnly(v: boolean) {
		this.update({ photosWifiOnly: v });
	}
	get vocab(): Vocab {
		return this.s.vocab ?? (getLocale() === 'en' ? 'en' : 'id');
	}
	set vocab(v: Vocab) {
		this.update({ vocab: v });
	}
	get showHijri() {
		return this.s.showHijri;
	}
	set showHijri(v: boolean) {
		this.update({ showHijri: v });
	}
	get showJavanese() {
		return this.s.showJavanese;
	}
	set showJavanese(v: boolean) {
		this.update({ showJavanese: v });
	}
	get cardSubtitle(): CardSubtitleMode {
		return this.s.cardSubtitle ?? 'auto';
	}
	set cardSubtitle(v: CardSubtitleMode) {
		this.update({ cardSubtitle: v });
	}

	private update(p: Partial<Settings>) {
		this.s = { ...this.s, ...p };
		localStorage.setItem(KEY, JSON.stringify(this.s));
	}
}

export const settings = new SettingsStore();
