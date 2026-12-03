import { ulid } from 'ulid';
import { db, kvGet, kvSet, type Op, type SyncRow } from '#lib/db/db.js';
import { applyRemoteOps, commit, getDeviceId, isValidOp, mergeBaseRows, reduceOps, type BaseRow, type Change } from '#lib/db/ops.js';
import type { Tree, TreeRole } from '#lib/model/types.js';
import * as drive from '#lib/drive/drive.js';

export const ROOT_NAME = 'Sedulur';
const MANIFEST = 'tree.json';
const COMPACT_AFTER = 30;

export type Manifest = {
	format: 'sedulur-tree';
	schemaVersion: 1;
	id: string;
	name: string;
	createdAt: number;
	createdBy?: string;
	homePersonId?: string;
};

export type Suggestion = {
	id: string;
	fileId?: string;
	author: string;
	authorName?: string;
	createdAt: number;
	message?: string;
	ops: Op[];
	status: 'pending' | 'approved' | 'rejected';
	reviewedBy?: string;
	reviewedAt?: number;
	reason?: string;
};

async function rootFolderId(): Promise<string> {
	const cached = await kvGet<string>('driveRootId');
	if (cached) {
		try {
			const f = await drive.getFile(cached);
			if (f.mimeType === drive.FOLDER_MIME) return cached;
		} catch {
			// recreate below
		}
	}
	const found = await drive.listFiles(`'root' in parents and name = '${ROOT_NAME}' and mimeType = '${drive.FOLDER_MIME}' and trashed = false`);
	const root = found[0] ?? (await drive.createFolder(ROOT_NAME, undefined, { sedulur: 'root' }));
	await kvSet('driveRootId', root.id);
	return root.id;
}

export async function createRemoteTree(tree: Tree, author?: string): Promise<Tree> {
	const root = await rootFolderId();
	const folder = await drive.createFolder(tree.name, root, { sedulur: 'tree', treeId: tree.id });
	const [changes, suggestions, media] = await Promise.all([
		drive.createFolder('changes', folder.id),
		drive.createFolder('suggestions', folder.id),
		drive.createFolder('media', folder.id)
	]);
	const manifest: Manifest = { format: 'sedulur-tree', schemaVersion: 1, id: tree.id, name: tree.name, createdAt: tree.createdAt, createdBy: author, homePersonId: tree.homePersonId };
	await drive.createFile(folder.id, MANIFEST, JSON.stringify(manifest, null, 2), 'application/json', { sedulur: 'manifest' });
	const updated: Tree = {
		...tree,
		role: 'owner',
		driveFolderId: folder.id,
		changesFolderId: changes.id,
		suggestionsFolderId: suggestions.id,
		mediaFolderId: media.id,
		ownerEmail: author
	};
	await db.trees.put(updated);
	return updated;
}

// Moves a local-only tree to Drive: every entity becomes one op in the first change file.
export async function uploadLocalTree(tree: Tree, author?: string): Promise<Tree> {
	const remote = await createRemoteTree({ ...tree }, author);
	const rows = await db.entities.where('treeId').equals(tree.id).toArray();
	for (const r of rows) await db.outbox.add({ treeId: tree.id, op: { id: ulid(), k: r.kind, e: r.id, p: r.fields, h: Object.values(r.clocks).sort().at(-1) ?? '', a: author } });
	return remote;
}

function roleOf(folder: drive.DriveFile): TreeRole {
	if (folder.ownedByMe) return 'owner';
	return folder.capabilities?.canAddChildren ? 'writer' : 'reader';
}

export async function attachRemoteTree(folderId: string): Promise<Tree> {
	const folder = await drive.getFile(folderId);
	if (folder.mimeType !== drive.FOLDER_MIME) throw new Error('not_a_folder');
	const children = await drive.listChildren(folderId);
	const manifestFile = children.find((f) => f.name === MANIFEST);
	if (!manifestFile) throw new Error('not_a_tree');
	const manifest = await drive.readJson<Manifest>(manifestFile.id);
	if (!manifest || typeof manifest !== 'object' || manifest.format !== 'sedulur-tree' || typeof manifest.id !== 'string' || !manifest.id || typeof manifest.name !== 'string') {
		throw new Error('not_a_tree');
	}
	const sub = (name: string) => children.find((f) => f.name === name && f.mimeType === drive.FOLDER_MIME)?.id;
	const existing = await db.trees.get(manifest.id);
	const tree: Tree = {
		...(existing ?? { createdAt: manifest.createdAt }),
		id: manifest.id,
		name: manifest.name,
		homePersonId: existing?.homePersonId ?? manifest.homePersonId,
		driveFolderId: folderId,
		changesFolderId: sub('changes'),
		suggestionsFolderId: sub('suggestions'),
		mediaFolderId: sub('media'),
		role: roleOf(folder),
		ownerEmail: folder.owners?.[0]?.emailAddress
	};
	if (!tree.changesFolderId) throw new Error('not_a_tree');
	await db.trees.put(tree);
	return tree;
}

export type RemoteTreeInfo = { folderId: string; name: string; owner?: string; shared: boolean };

export async function discoverRemoteTrees(): Promise<RemoteTreeInfo[]> {
	const out: RemoteTreeInfo[] = [];
	const files = await drive.listFiles(
		`mimeType = '${drive.FOLDER_MIME}' and appProperties has { key='sedulur' and value='tree' } and trashed = false`,
		'id,name,ownedByMe,owners(emailAddress)'
	);
	for (const f of files) out.push({ folderId: f.id, name: f.name, owner: f.owners?.[0]?.emailAddress, shared: !f.ownedByMe });
	return out;
}

async function syncRow(treeId: string): Promise<SyncRow> {
	return (await db.sync.get(treeId)) ?? { treeId, processed: {}, baseVersions: {} };
}

function parseJsonl(text: string): Op[] {
	return text
		.split('\n')
		.filter((l) => l.trim())
		.map((l) => {
			try {
				return JSON.parse(l) as unknown;
			} catch {
				return null;
			}
		})
		.filter(isValidOp);
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
	let i = 0;
	await Promise.all(
		Array.from({ length: Math.min(n, items.length) }, async () => {
			while (i < items.length) await fn(items[i++]);
		})
	);
}

export type SyncReport = { pushed: number; pulled: number; compacted: boolean; suggestions: number };

export async function syncTree(treeId: string): Promise<SyncReport> {
	const tree = await db.trees.get(treeId);
	if (!tree?.changesFolderId || tree.role === 'local') return { pushed: 0, pulled: 0, compacted: false, suggestions: 0 };
	const deviceId = await getDeviceId();
	const state = await syncRow(treeId);
	const report: SyncReport = { pushed: 0, pulled: 0, compacted: false, suggestions: 0 };

	// Refresh manifest + role so renames and permission changes show up.
	try {
		const fresh = await attachRemoteTree(tree.driveFolderId!);
		Object.assign(tree, fresh);
	} catch (e) {
		if (e instanceof drive.DriveError && e.status === 404) throw new Error('folder_missing');
		throw e;
	}

	if (tree.role === 'reader') {
		report.suggestions = await pushSuggestions(tree);
	} else {
		const pending = await db.outbox.where('treeId').equals(treeId).sortBy('seq');
		for (let i = 0; i < pending.length; i += 2000) {
			const batch = pending.slice(i, i + 2000);
			const file = await drive.createFile(tree.changesFolderId, `${deviceId}-${ulid()}.jsonl`, batch.map((r) => JSON.stringify(r.op)).join('\n') + '\n', 'application/x-ndjson');
			state.processed[file.id] = true;
			await db.sync.put(state);
			await db.outbox.bulkDelete(batch.map((r) => r.seq!));
			report.pushed += batch.length;
		}
	}

	const files = await drive.listChildren(tree.changesFolderId);
	const seen = new Set(files.map((f) => f.id));
	for (const id of Object.keys(state.processed)) if (!seen.has(id)) delete state.processed[id];
	for (const id of Object.keys(state.baseVersions)) if (!seen.has(id)) delete state.baseVersions[id];

	const bases = files.filter((f) => f.name.endsWith('.base.json') && state.baseVersions[f.id] !== (f.version ?? f.modifiedTime));
	await pool(bases, 3, async (f) => {
		const body = await drive.readJson<{ rows: BaseRow[] }>(f.id);
		report.pulled += await mergeBaseRows(treeId, body.rows ?? []);
		state.baseVersions[f.id] = f.version ?? f.modifiedTime ?? '';
	});
	const opsFiles = files.filter((f) => f.name.endsWith('.jsonl') && !state.processed[f.id]).sort((a, b) => a.name.localeCompare(b.name));
	await pool(opsFiles, 4, async (f) => {
		const ops = parseJsonl(await drive.readText(f.id));
		report.pulled += await applyRemoteOps(treeId, ops);
		state.processed[f.id] = true;
	});
	await db.sync.put(state);

	if (tree.role !== 'reader') {
		const own = files.filter((f) => f.name.startsWith(`${deviceId}-`) && f.name.endsWith('.jsonl'));
		if (own.length > COMPACT_AFTER) {
			await compactOwn(tree, deviceId, own, files.find((f) => f.name === `${deviceId}.base.json`), state);
			report.compacted = true;
		}
	}

	await db.trees.update(treeId, { lastSyncAt: Date.now() });
	return report;
}

async function compactOwn(tree: Tree, deviceId: string, own: drive.DriveFile[], baseFile: drive.DriveFile | undefined, state: SyncRow) {
	const base = baseFile ? ((await drive.readJson<{ rows: BaseRow[] }>(baseFile.id)).rows ?? []) : [];
	const ops: Op[] = [];
	await pool(own, 4, async (f) => {
		ops.push(...parseJsonl(await drive.readText(f.id)));
	});
	const rows = reduceOps(base, ops);
	const body = JSON.stringify({ format: 'sedulur-base', deviceId, updatedAt: Date.now(), rows });
	const written = baseFile ? await drive.updateFile(baseFile.id, body) : await drive.createFile(tree.changesFolderId!, `${deviceId}.base.json`, body);
	state.baseVersions[written.id] = written.version ?? written.modifiedTime ?? '';
	await db.sync.put(state);
	// The base file now holds everything these files contained, so they can go.
	await pool(own, 4, async (f) => {
		await drive.deleteFile(f.id);
		delete state.processed[f.id];
	});
	await db.sync.put(state);
}

export async function updateManifest(tree: Tree, patch: Partial<Manifest>): Promise<void> {
	if (!tree.driveFolderId) return;
	const file = await drive.findChild(tree.driveFolderId, MANIFEST);
	if (!file) return;
	const cur = await drive.readJson<Manifest>(file.id);
	await drive.updateFile(file.id, JSON.stringify({ ...cur, ...patch }, null, 2));
	if (patch.name) await drive.updateMetadata(tree.driveFolderId, { name: patch.name });
}

async function pushSuggestions(tree: Tree): Promise<number> {
	if (!tree.suggestionsFolderId) return 0;
	const rows = await db.suggestionOutbox.where('treeId').equals(tree.id).toArray();
	for (const r of rows) {
		const s: Suggestion = { id: r.id, author: r.ops[0]?.a ?? '', createdAt: r.createdAt, message: r.message, ops: r.ops, status: 'pending' };
		await drive.createFile(tree.suggestionsFolderId, `${r.id}.json`, JSON.stringify(s), 'application/json', { sedulur: 'suggestion' });
		await db.suggestionOutbox.delete(r.seq!);
	}
	return rows.length;
}

export async function listSuggestions(tree: Tree): Promise<Suggestion[]> {
	if (!tree.suggestionsFolderId) return [];
	const files = (await drive.listChildren(tree.suggestionsFolderId)).filter((f) => f.name.endsWith('.json'));
	const out: Suggestion[] = [];
	await pool(files.slice(0, 200), 4, async (f) => {
		try {
			const raw = await drive.readJson<Partial<Suggestion>>(f.id);
			if (
				!raw ||
				typeof raw !== 'object' ||
				typeof raw.id !== 'string' ||
				typeof raw.author !== 'string' ||
				typeof raw.createdAt !== 'number' ||
				!Array.isArray(raw.ops) ||
				!['pending', 'approved', 'rejected'].includes(raw.status ?? '')
			) {
				return;
			}
			out.push({ ...(raw as Suggestion), ops: raw.ops.filter(isValidOp), fileId: f.id });
		} catch {
			// unreadable suggestion, skip
		}
	});
	return out.sort((a, b) => b.createdAt - a.createdAt);
}

export async function reviewSuggestion(tree: Tree, s: Suggestion, decision: 'approved' | 'rejected', reviewer: string, reason?: string, edited?: Change[]) {
	if (s.status !== 'pending') return;
	if (decision === 'approved') {
		const changes = edited ?? s.ops.filter(isValidOp).map((o) => ({ kind: o.k, id: o.e, patch: o.p }));
		await commit(tree.id, changes);
	}
	const next: Suggestion = { ...s, status: decision, reviewedBy: reviewer, reviewedAt: Date.now(), reason };
	delete next.fileId;
	if (s.fileId) await drive.updateFile(s.fileId, JSON.stringify(next));
}

export async function shareTree(tree: Tree, email: string, role: 'writer' | 'reader', message?: string) {
	if (!tree.driveFolderId) throw new Error('local_tree');
	await drive.createPermission(tree.driveFolderId, email, role, message);
	if (role === 'reader' && tree.suggestionsFolderId) await drive.createPermission(tree.suggestionsFolderId, email, 'writer', undefined, false);
}

export async function listMembers(tree: Tree) {
	if (!tree.driveFolderId) return [];
	return (await drive.listPermissions(tree.driveFolderId)).filter((p) => p.type === 'user' || p.type === 'anyone' || p.type === 'domain');
}

export async function removeMember(tree: Tree, perm: drive.Permission) {
	if (!tree.driveFolderId) return;
	await drive.deletePermission(tree.driveFolderId, perm.id);
	if (tree.suggestionsFolderId && perm.emailAddress) {
		const sp = (await drive.listPermissions(tree.suggestionsFolderId)).find((p) => p.emailAddress === perm.emailAddress && p.role !== 'owner');
		if (sp) await drive.deletePermission(tree.suggestionsFolderId, sp.id);
	}
}

export async function forgetLocalTree(treeId: string) {
	await db.transaction('rw', [db.trees, db.entities, db.outbox, db.history, db.sync, db.suggestionOutbox, db.mediaCache], async () => {
		await db.entities.where('treeId').equals(treeId).delete();
		await db.outbox.where('treeId').equals(treeId).delete();
		await db.history.where('treeId').equals(treeId).delete();
		await db.suggestionOutbox.where('treeId').equals(treeId).delete();
		await db.sync.delete(treeId);
		await db.mediaCache.where('key').startsWith(`${treeId}:`).delete();
		await db.trees.delete(treeId);
	});
}
