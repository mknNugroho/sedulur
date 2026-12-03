import { Dexie, type EntityTable } from 'dexie';
import type { EntityKind, Tree } from '#lib/model/types.js';
import type { Hlc } from '#lib/sync/hlc.js';

export type FieldValue = unknown;
export type Patch = Record<string, FieldValue>;

export type Op = {
	id: string;
	k: EntityKind;
	e: string;
	p: Patch;
	h: Hlc;
	a?: string;
};

export type EntityRow = {
	treeId: string;
	kind: EntityKind;
	id: string;
	fields: Record<string, FieldValue>;
	clocks: Record<string, Hlc>;
	data: Record<string, unknown>;
	deleted: 0 | 1;
	updatedAt: number;
};

export type OutboxRow = { seq?: number; treeId: string; op: Op };

export type SuggestionOutboxRow = {
	seq?: number;
	treeId: string;
	id: string;
	message?: string;
	ops: Op[];
	createdAt: number;
};

export type HistoryRow = {
	seq?: number;
	treeId: string;
	entityId: string;
	kind: EntityKind;
	opId: string;
	h: Hlc;
	a?: string;
	patch: Patch;
};

export type SyncRow = {
	treeId: string;
	processed: Record<string, true>;
	baseVersions: Record<string, string>;
	ownBaseFileId?: string;
	manifestVersion?: string;
	lastError?: string;
};

export type MediaCacheRow = { key: string; blob: Blob; at: number };
export type KvRow = { key: string; value: unknown };

export class SedulurDB extends Dexie {
	trees!: EntityTable<Tree, 'id'>;
	entities!: Dexie.Table<EntityRow, [string, EntityKind, string]>;
	outbox!: EntityTable<OutboxRow, 'seq'>;
	suggestionOutbox!: EntityTable<SuggestionOutboxRow, 'seq'>;
	history!: EntityTable<HistoryRow, 'seq'>;
	sync!: EntityTable<SyncRow, 'treeId'>;
	mediaCache!: EntityTable<MediaCacheRow, 'key'>;
	kv!: EntityTable<KvRow, 'key'>;

	constructor(name = 'sedulur') {
		super(name);
		this.version(1).stores({
			trees: 'id, lastOpenedAt',
			entities: '[treeId+kind+id], [treeId+kind], treeId',
			outbox: '++seq, treeId',
			suggestionOutbox: '++seq, treeId',
			history: '++seq, [treeId+entityId], treeId',
			sync: 'treeId',
			mediaCache: 'key, at',
			kv: 'key'
		});
	}
}

export let db = new SedulurDB();

export function useDatabase(name: string): SedulurDB {
	db = new SedulurDB(name);
	return db;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
	return (await db.kv.get(key))?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
	await db.kv.put({ key, value });
}
