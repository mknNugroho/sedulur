import type { EntityKind } from '#lib/model/types.js';
import type { FieldValue, Patch } from './db';

// Collection fields are stored as one key per member ("children:<personId>") so two
// people adding different children to the same family at the same time both win.
const SET_FIELDS: Partial<Record<EntityKind, Record<string, 'object' | 'flag' | 'ordered'>>> = {
	family: { children: 'object', partnerIds: 'ordered' },
	event: { personIds: 'flag' },
	media: { personIds: 'flag' },
	note: { personIds: 'flag' }
};

export const DELETED = '_deleted';

function setFieldsOf(kind: EntityKind) {
	return SET_FIELDS[kind] ?? {};
}

function memberKey(field: string, item: unknown): string {
	if (typeof item === 'string') return item;
	return (item as { personId: string }).personId;
}

export function toFields(kind: EntityKind, data: Record<string, unknown>): Record<string, FieldValue> {
	const sets = setFieldsOf(kind);
	const out: Record<string, FieldValue> = {};
	for (const [k, v] of Object.entries(data)) {
		if (k === 'id' || v === undefined) continue;
		const mode = sets[k];
		if (mode && Array.isArray(v)) {
			v.forEach((item, idx) => {
				const key = `${k}:${memberKey(k, item)}`;
				if (mode === 'object') {
					const { personId: _pid, ...rest } = item as Record<string, unknown>;
					out[key] = rest;
				} else if (mode === 'ordered') out[key] = idx;
				else out[key] = true;
			});
		} else out[k] = v;
	}
	return out;
}

export function materialize(kind: EntityKind, id: string, fields: Record<string, FieldValue>): Record<string, unknown> {
	const sets = setFieldsOf(kind);
	const data: Record<string, unknown> = { id };
	for (const f of Object.keys(sets)) data[f] = [];
	const ordered: Record<string, [string, number][]> = {};
	for (const [k, v] of Object.entries(fields)) {
		if (v === null || v === undefined || k === DELETED) continue;
		const sep = k.indexOf(':');
		if (sep > 0 && sets[k.slice(0, sep)]) {
			const f = k.slice(0, sep);
			const member = k.slice(sep + 1);
			const mode = sets[f];
			if (mode === 'object') (data[f] as unknown[]).push({ personId: member, ...(v as object) });
			else if (mode === 'ordered') (ordered[f] ??= []).push([member, Number(v)]);
			else (data[f] as unknown[]).push(member);
		} else data[k] = v;
	}
	for (const [f, list] of Object.entries(ordered)) {
		data[f] = list.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([m]) => m);
	}
	if (kind === 'family') {
		(data.children as { order?: number; personId: string }[]).sort(
			(a, b) => (a.order ?? 1e9) - (b.order ?? 1e9)
		);
	}
	return data;
}

function same(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export function diffFields(prev: Record<string, FieldValue>, next: Record<string, FieldValue>): Patch {
	const patch: Patch = {};
	for (const [k, v] of Object.entries(next)) {
		if (!same(prev[k], v)) patch[k] = v;
	}
	for (const k of Object.keys(prev)) {
		if (k === DELETED) continue;
		if (!(k in next) && prev[k] !== null && prev[k] !== undefined) patch[k] = null;
	}
	return patch;
}
