import { ulid } from 'ulid';
import { db, type Op, type SyncRow } from '#lib/db/db.js';
import { applyRemoteOps, commit, isValidOp, type Change } from '#lib/db/ops.js';
import type { Tree } from '#lib/model/types.js';
import type { Permission } from '#lib/drive/drive.js';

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

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, init);
	if (!res.ok) {
		const msg = await res.text().catch(() => res.statusText);
		throw new Error(msg || `http_${res.status}`);
	}
	return (await res.json()) as T;
}

export async function createRemoteTree(tree: Tree, author?: string): Promise<Tree> {
	const { tree: created } = await apiJson<{ tree: Tree }>('/api/trees', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			id: tree.id,
			name: tree.name,
			homePersonId: tree.homePersonId,
			createdAt: tree.createdAt
		})
	});
	const updated: Tree = {
		...tree,
		...created,
		role: 'owner',
		ownerEmail: created.ownerEmail ?? author
	};
	await db.trees.put(updated);
	return updated;
}

// Moves a local-only tree to Cloudflare D1: every entity becomes one op in the outbox.
export async function uploadLocalTree(tree: Tree, author?: string): Promise<Tree> {
	const remote = await createRemoteTree({ ...tree }, author);
	const rows = await db.entities.where('treeId').equals(tree.id).toArray();
	for (const r of rows) {
		await db.outbox.add({
			treeId: tree.id,
			op: { id: ulid(), k: r.kind, e: r.id, p: r.fields, h: Object.values(r.clocks).sort().at(-1) ?? '', a: author }
		});
	}
	return remote;
}

export async function attachRemoteTree(treeId: string): Promise<Tree> {
	const { tree: remote } = await apiJson<{ tree: Tree }>(`/api/trees/${encodeURIComponent(treeId)}`);
	const existing = await db.trees.get(remote.id);
	const tree: Tree = {
		...(existing ?? { createdAt: remote.createdAt }),
		id: remote.id,
		name: remote.name,
		homePersonId: existing?.homePersonId ?? remote.homePersonId,
		claimedPersonId: remote.claimedPersonId ?? existing?.claimedPersonId,
		lastOpenedAt: existing?.lastOpenedAt ?? remote.createdAt ?? Date.now(),
		role: remote.role,
		ownerEmail: remote.ownerEmail
	};
	await db.trees.put(tree);
	return tree;
}

export type RemoteTreeInfo = { folderId: string; name: string; owner?: string; shared: boolean };

export async function discoverRemoteTrees(): Promise<RemoteTreeInfo[]> {
	const { trees } = await apiJson<{ trees: Tree[] }>('/api/trees');
	return trees.map((t) => ({
		folderId: t.id,
		name: t.name,
		owner: t.ownerEmail,
		shared: t.role !== 'owner'
	}));
}

async function syncRow(treeId: string): Promise<SyncRow> {
	return (await db.sync.get(treeId)) ?? { treeId, processed: {}, baseVersions: {} };
}

export type SyncReport = { pushed: number; pulled: number; compacted: boolean; suggestions: number };

export async function syncTree(treeId: string): Promise<SyncReport> {
	const tree = await db.trees.get(treeId);
	if (!tree || tree.role === 'local') return { pushed: 0, pulled: 0, compacted: false, suggestions: 0 };

	const state = await syncRow(treeId);
	const report: SyncReport = { pushed: 0, pulled: 0, compacted: false, suggestions: 0 };

	const fresh = await attachRemoteTree(treeId);
	Object.assign(tree, fresh);

	if (tree.role === 'reader') {
		report.suggestions = await pushSuggestions(tree);
	} else {
		const pending = await db.outbox.where('treeId').equals(treeId).sortBy('seq');
		for (let i = 0; i < pending.length; i += 500) {
			const batch = pending.slice(i, i + 500);
			await apiJson(`/api/trees/${encodeURIComponent(treeId)}/sync`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ops: batch.map((r) => r.op) })
			});
			await db.outbox.bulkDelete(batch.map((r) => r.seq!));
			report.pushed += batch.length;
		}
	}

	let after = Number(state.manifestVersion ?? '0') || 0;
	let hasMore = true;
	while (hasMore) {
		const res = await apiJson<{ ops: Op[]; lastSeq: number; hasMore: boolean }>(
			`/api/trees/${encodeURIComponent(treeId)}/sync?after=${after}`
		);
		const valid = (res.ops ?? []).filter(isValidOp);
		if (valid.length) report.pulled += await applyRemoteOps(treeId, valid);
		after = res.lastSeq;
		hasMore = !!res.hasMore;
		state.manifestVersion = String(after);
		await db.sync.put(state);
	}

	await db.trees.update(treeId, { lastSyncAt: Date.now() });
	return report;
}

export async function fullResyncTree(treeId: string): Promise<SyncReport> {
	await syncTree(treeId);
	await db.transaction('rw', [db.entities, db.history, db.sync], async () => {
		await db.entities.where('treeId').equals(treeId).delete();
		await db.history.where('treeId').equals(treeId).delete();
		await db.sync.put({ treeId, manifestVersion: '0', processed: {}, baseVersions: {} });
	});
	return syncTree(treeId);
}

export async function updateManifest(tree: Tree, patch: Partial<Manifest>): Promise<void> {
	if (tree.role === 'local') return;
	await apiJson(`/api/trees/${encodeURIComponent(tree.id)}`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			...(patch.name !== undefined ? { name: patch.name } : {}),
			...(patch.homePersonId !== undefined ? { homePersonId: patch.homePersonId } : {})
		})
	});
}

async function pushSuggestions(tree: Tree): Promise<number> {
	const rows = await db.suggestionOutbox.where('treeId').equals(tree.id).toArray();
	for (const r of rows) {
		await apiJson(`/api/trees/${encodeURIComponent(tree.id)}/suggestions`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				id: r.id,
				message: r.message,
				ops: r.ops,
				createdAt: r.createdAt
			})
		});
		await db.suggestionOutbox.delete(r.seq!);
	}
	return rows.length;
}

export async function listSuggestions(tree: Tree): Promise<Suggestion[]> {
	if (tree.role === 'local') return [];
	const { suggestions } = await apiJson<{ suggestions: Suggestion[] }>(
		`/api/trees/${encodeURIComponent(tree.id)}/suggestions`
	);
	return suggestions;
}

export async function reviewSuggestion(
	tree: Tree,
	s: Suggestion,
	decision: 'approved' | 'rejected',
	_reviewer: string,
	reason?: string,
	edited?: Change[]
) {
	if (s.status !== 'pending') return;
	if (decision === 'approved') {
		const changes = edited ?? s.ops.filter(isValidOp).map((o) => ({ kind: o.k, id: o.e, patch: o.p }));
		await commit(tree.id, changes);
	}
	await apiJson(`/api/trees/${encodeURIComponent(tree.id)}/suggestions`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ id: s.id, decision, reason })
	});
}

export async function shareTree(tree: Tree, email: string, role: 'writer' | 'reader', _message?: string) {
	if (tree.role === 'local') throw new Error('local_tree');
	await apiJson(`/api/trees/${encodeURIComponent(tree.id)}/members`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email, role })
	});
}

export async function listMembers(tree: Tree): Promise<Permission[]> {
	if (tree.role !== 'owner') return [];
	const { members } = await apiJson<{ members: Permission[] }>(
		`/api/trees/${encodeURIComponent(tree.id)}/members`
	);
	return members;
}

export async function removeMember(tree: Tree, perm: Permission) {
	if (tree.role !== 'owner') return;
	await apiJson(`/api/trees/${encodeURIComponent(tree.id)}/members`, {
		method: 'DELETE',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email: perm.emailAddress ?? perm.id })
	});
}

export async function forgetLocalTree(treeId: string) {
	await db.transaction('rw', [db.trees, db.entities, db.outbox, db.history, db.sync, db.suggestionOutbox, db.mediaCache], async () => {
		await db.trees.delete(treeId);
		await db.entities.where('treeId').equals(treeId).delete();
		await db.outbox.where('treeId').equals(treeId).delete();
		await db.history.where('treeId').equals(treeId).delete();
		await db.sync.delete(treeId);
		await db.suggestionOutbox.where('treeId').equals(treeId).delete();
		await db.mediaCache.where('key').startsWith(`${treeId}:`).delete();
	});
}
