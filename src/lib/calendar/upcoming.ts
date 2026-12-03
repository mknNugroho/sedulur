import type { Graph } from '#lib/model/graph.js';
import type { Person } from '#lib/model/types.js';
import { addDays, daysBetween, fuzzyToUtc, nextGregorianAnniversary, nextHijriAnniversary, nextWeton, selamatanDates, todayUtc, weton } from './calendar';

export type Upcoming = {
	person: Person;
	kind: 'birthday' | 'weton' | 'haul' | 'selamatan' | 'death-anniversary';
	date: Date;
	inDays: number;
	detail?: string;
	years?: number;
};

export function upcomingDates(g: Graph, opts: { days?: number; hijri?: boolean; javanese?: boolean; now?: Date } = {}): Upcoming[] {
	const today = todayUtc(opts.now);
	const horizon = opts.days ?? 30;
	const end = addDays(today, horizon);
	const out: Upcoming[] = [];
	const push = (u: Omit<Upcoming, 'inDays'>) => {
		const inDays = daysBetween(today, u.date);
		if (inDays >= 0 && inDays <= horizon) out.push({ ...u, inDays });
	};
	for (const p of g.persons.values()) {
		const b = p.birth?.date;
		if (p.living && b?.m && b.d && (!b.qualifier || b.qualifier === 'exact')) {
			const next = nextGregorianAnniversary(b.m, b.d, today);
			push({ person: p, kind: 'birthday', date: next, years: b.y ? next.getUTCFullYear() - b.y : undefined });
		}
		const bd = fuzzyToUtc(b);
		if (p.living && bd && opts.javanese) push({ person: p, kind: 'weton', date: nextWeton(bd, today), detail: weton(bd).label });
		const dd = fuzzyToUtc(p.death?.date);
		if (!p.living && dd) {
			if (opts.hijri) {
				const next = nextHijriAnniversary(dd, today);
				if (next <= end) push({ person: p, kind: 'haul', date: next });
			} else {
				const d = p.death!.date!;
				push({ person: p, kind: 'death-anniversary', date: nextGregorianAnniversary(d.m!, d.d!, today), years: undefined });
			}
			if (opts.javanese && daysBetween(dd, today) < 1100) {
				for (const s of selamatanDates(dd)) push({ person: p, kind: 'selamatan', date: s.date, detail: s.key });
			}
		}
	}
	return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}
