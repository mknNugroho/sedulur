const STEP_KEY = 'sedulur.onboarding';
const TIPS_KEY = 'sedulur.tips';

export type OnboardingStep = 'lang' | 'start' | 'self' | 'done';
export type TipKey = 'add-relative' | 'nav';

function read<T>(key: string, fallback: T): T {
	if (typeof localStorage === 'undefined') return fallback;
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

class OnboardingStore {
	step = $state<OnboardingStep>(read<OnboardingStep>(STEP_KEY, 'lang'));
	// True until the guide is first touched, so people who already have trees are not shown it unasked.
	fresh = $state(typeof localStorage !== 'undefined' && localStorage.getItem(STEP_KEY) === null);
	private tips = $state<TipKey[]>(read<TipKey[]>(TIPS_KEY, []));

	get active() {
		return this.step !== 'done';
	}

	go(step: OnboardingStep) {
		this.step = step;
		this.fresh = false;
		localStorage.setItem(STEP_KEY, JSON.stringify(step));
	}

	finish() {
		this.go('done');
	}

	showTip(key: TipKey) {
		return !this.tips.includes(key);
	}

	dismissTip(key: TipKey) {
		if (this.tips.includes(key)) return;
		this.tips = [...this.tips, key];
		localStorage.setItem(TIPS_KEY, JSON.stringify(this.tips));
	}

	reset() {
		this.tips = [];
		localStorage.removeItem(TIPS_KEY);
		this.go('lang');
	}
}

export const onboarding = new OnboardingStore();
