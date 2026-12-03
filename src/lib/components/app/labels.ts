import type { EventType, Person } from '#lib/model/types.js';
import { m } from '#lib/paraglide/messages.js';

export const EVENT_TYPES: EventType[] = ['education', 'work', 'migration', 'hajj', 'military', 'custom'];

export function eventTypeLabel(t: EventType): string {
	return {
		education: m.ev_education(),
		work: m.ev_work(),
		migration: m.ev_migration(),
		hajj: m.ev_hajj(),
		military: m.ev_military(),
		custom: m.ev_custom()
	}[t];
}

const PERSON_FIELDS: Partial<Record<keyof Person, () => string>> = {
	givenName: m.given_name,
	surname: m.surname,
	nickname: m.nicknames,
	sex: m.sex,
	birth: m.birth,
	death: m.death,
	living: m.deceased,
	photoMediaId: m.history_photo,
	domicile: m.domicile,
	address: m.home_address,
	bio: m.biography,
	contacts: m.history_contacts,
	tags: m.tags,
	clan: m.clan_name,
	privacy: m.privacy
};

export function patchSummary(patch: Record<string, unknown>): string {
	const keys = Object.keys(patch).filter((k) => !k.includes(':'));
	// A create writes every required field at once; edits only carry what changed.
	if (['givenName', 'sex', 'living', 'privacy'].every((k) => keys.includes(k))) return m.history_created();
	const labels = keys.map((k) => PERSON_FIELDS[k as keyof Person]?.()).filter((l): l is string => !!l);
	return [...new Set(labels)].join(', ') || m.relations();
}
