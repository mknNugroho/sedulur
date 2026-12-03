import { ulid } from 'ulid';
import { ENTITY_KINDS, type EntityKind } from '#lib/model/types.js';
import { HlcClock, type Hlc } from '#lib/sync/hlc.js';
import { db, kvGet, kvSet, type EntityRow, type FieldValue, type Op, type Patch } from './db';
import { DELETED, materialize } from './codec';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isSafeKey(k: string): boolean {
	return k.length > 0 && !UNSAFE_KEYS.has(k);
}

export function isValidKind(k: unknown): k is EntityKind {
	return typeof k === 'string' && (ENTITY_KINDS as readonly string[]).includes(k);
}

export function isValidOp(o: unknown): o is Op {
	if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
	const op = o as Record<string, unknown>;
	return (
		typeof op.id === 'string' &&
		op.id.length > 0 &&
		isValidKind(op.k) &&
		typeof op.e === 'string' &&
		op.e.length > 0 &&
		typeof op.h === 'string' &&
		op.h.length > 0 &&
		!!op.p &&
		typeof op.p === 'object' &&
		!Array.isArray(op.p)
	);
}

let clock: HlcClock | null = null;
let author: string | undefined;

export async function getDeviceId(): Promise<string> {
	let id = await kvGet<string>('deviceId');
	if (!id) {
		id = ulid().slice(-10).toLowerCase();
		await kvSet('deviceId', id);
	}
	return id;
}

export async function getClock(): Promise<HlcClock> {
	if (!clock) clock = new HlcClock(await getDeviceId());
	return clock;
}

export function setClock(c: HlcClock | null) {
	clock = c;
}

export function setAuthor(email: string | undefined) {
	author = email;
}

export type Change = { kind: EntityKind; id: string; patch: Patch };

export type CommitResult = { ops: Op[]; inverse: Change[] };

function emptyRow(treeId: string, kind: EntityKind, id: string): EntityRow {
	return { treeId, kind, id, fields: {}, clocks: {}, data: { id }, deleted: 0, updatedAt: 0 };
}

function applyToRow(row: EntityRow, patch: Patch, h: Hlc, force: boolean): boolean {
	let changed = false;
	for (const [k, v] of Object.entries(patch)) {
		if (!isSafeKey(k)) continue;
		const cur = row.clocks[k];
		if (!force && cur && cur >= h) continue;
		row.clocks[k] = h;
		if (v === null || v === undefined) delete row.fields[k];
		else row.fields[k] = v as FieldValue;
		changed = true;
	}
	if (changed) {
		row.deleted = row.fields[DELETED] ? 1 : 0;
		row.data = materialize(row.kind, row.id, row.fields);
		row.updatedAt = Date.now();
	}
	return changed;
}

export async function makeOps(changes: Change[]): Promise<Op[]> {
	const c = await getClock();
	return changes
		.filter((ch) => Object.keys(ch.patch).length > 0)
		// Patches often come straight from Svelte $state proxies, which IndexedDB cannot clone.
		.map((ch) => ({ id: ulid(), k: ch.kind, e: ch.id, p: JSON.parse(JSON.stringify(ch.patch)) as Patch, h: c.tick(), a: author }));
}

// Applies local edits. Writers queue the ops for Drive; readers never reach here
// (their edits become suggestions instead).
export async function commit(treeId: string, changes: Change[]): Promise<CommitResult> {
	const ops = await makeOps(changes);
	const inverse: Change[] = [];
	const tree = await db.trees.get(treeId);
	await db.transaction('rw', [db.entities, db.outbox, db.history], async () => {
		for (const op of ops) {
			const row = (await db.entities.get([treeId, op.k, op.e])) ?? emptyRow(treeId, op.k, op.e);
			const prev: Patch = {};
			for (const k of Object.keys(op.p)) prev[k] = row.fields[k] ?? null;
			inverse.unshift({ kind: op.k, id: op.e, patch: prev });
			applyToRow(row, op.p, op.h, true);
			await db.entities.put(row);
			if (tree && tree.role !== 'local') await db.outbox.add({ treeId, op });
			await db.history.add({ treeId, entityId: op.e, kind: op.k, opId: op.id, h: op.h, a: op.a, patch: op.p });
		}
	});
	return { ops, inverse };
}

export async function applyRemoteOps(treeId: string, ops: Op[]): Promise<number> {
	if (!ops.length) return 0;
	const c = await getClock();
	let changed = 0;
	await db.transaction('rw', [db.entities, db.history], async () => {
		const cache = new Map<string, EntityRow>();
		for (const op of ops) {
			if (!isValidOp(op)) continue;
			c.receive(op.h);
			const key = `${op.k}|${op.e}`;
			const row = cache.get(key) ?? (await db.entities.get([treeId, op.k, op.e])) ?? emptyRow(treeId, op.k, op.e);
			cache.set(key, row);
			if (applyToRow(row, op.p, op.h, false)) {
				changed++;
				await db.history.add({ treeId, entityId: op.e, kind: op.k, opId: op.id, h: op.h, a: op.a, patch: op.p });
			}
		}
		await db.entities.bulkPut([...cache.values()]);
	});
	return changed;
}

export type BaseRow = { k: EntityKind; e: string; f: Record<string, FieldValue>; c: Record<string, Hlc> };

export async function mergeBaseRows(treeId: string, rows: BaseRow[]): Promise<number> {
	if (!Array.isArray(rows) || !rows.length) return 0;
	const c = await getClock();
	let changed = 0;
	await db.transaction('rw', [db.entities], async () => {
		const out: EntityRow[] = [];
		for (const r of rows) {
			if (!r || typeof r !== 'object' || !isValidKind(r.k) || typeof r.e !== 'string' || !r.e || !r.f || typeof r.f !== 'object' || !r.c || typeof r.c !== 'object') continue;
			const row = (await db.entities.get([treeId, r.k, r.e])) ?? emptyRow(treeId, r.k, r.e);
			let rowChanged = false;
			for (const [field, h] of Object.entries(r.c)) {
				if (!isSafeKey(field) || typeof h !== 'string' || !h) continue;
				c.receive(h);
				const value = Object.prototype.hasOwnProperty.call(r.f, field) ? r.f[field] : null;
				if (applyToRow(row, { [field]: value }, h, false)) rowChanged = true;
			}
			if (rowChanged) {
				changed++;
				out.push(row);
			}
		}
		await db.entities.bulkPut(out);
	});
	return changed;
}

export async function exportRows(treeId: string): Promise<BaseRow[]> {
	const rows = await db.entities.where('treeId').equals(treeId).toArray();
	return rows.map((r) => ({ k: r.kind, e: r.id, f: r.fields, c: r.clocks }));
}

// Reduces ops to the latest value per field, the format used for compacted base files.
export function reduceOps(base: BaseRow[], ops: Op[]): BaseRow[] {
	const map = new Map<string, BaseRow>();
	for (const r of base) {
		if (!r || typeof r !== 'object' || !isValidKind(r.k) || typeof r.e !== 'string' || !r.e) continue;
		map.set(`${r.k}|${r.e}`, { k: r.k, e: r.e, f: { ...r.f }, c: { ...r.c } });
	}
	for (const op of ops) {
		if (!isValidOp(op)) continue;
		const key = `${op.k}|${op.e}`;
		let r = map.get(key);
		if (!r) {
			r = { k: op.k, e: op.e, f: {}, c: {} };
			map.set(key, r);
		}
		for (const [field, v] of Object.entries(op.p)) {
			if (!isSafeKey(field)) continue;
			if (r.c[field] && r.c[field] >= op.h) continue;
			r.c[field] = op.h;
			if (v === null || v === undefined) delete r.f[field];
			else r.f[field] = v;
		}
	}
	return [...map.values()];
}
