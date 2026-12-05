import { liveQuery } from 'dexie';
import type MiniSearch from 'minisearch';
import { toast } from 'svelte-sonner';
import { ulid } from 'ulid';
import { db } from '#lib/db/db.js';
import { commit, makeOps, type Change } from '#lib/db/ops.js';
import { buildGraph, emptyTreeData, type Graph, type TreeData } from '#lib/model/graph.js';
import type { Tree } from '#lib/model/types.js';
import { buildDocs, createIndex, type SearchDoc } from '#lib/search/search.js';
import { m } from '#lib/paraglide/messages.js';

class TreeState {
	id = $state<string | null>(null);
	tree = $state<Tree | null>(null);
	graph = $state.raw<Graph>(buildGraph(emptyTreeData()));
	index = $state.raw<MiniSearch<SearchDoc> | null>(null);
	loaded = $state(false);
	missing = $state(false);

	private subs: { unsubscribe(): void }[] = [];
	private indexTimer: ReturnType<typeof setTimeout> | null = null;

	get canEdit() {
		return this.tree?.role !== 'reader';
	}

	get isReader() {
		return this.tree?.role === 'reader';
	}

	open(id: string) {
		if (this.id === id) return;
		this.close();
		this.id = id;
		this.loaded = false;
		this.missing = false;
		let touched = false;
		this.subs.push(
			liveQuery(() => db.trees.get(id)).subscribe((t) => {
				this.tree = t ?? null;
				this.missing = !t;
				if (t && !touched) {
					touched = true;
					void db.trees.update(id, { lastOpenedAt: Date.now() });
				}
			})
		);
		this.subs.push(
			liveQuery(() => db.entities.where('treeId').equals(id).toArray()).subscribe((rows) => {
				const data: TreeData = emptyTreeData();
				for (const r of rows) {
					if (r.deleted) continue;
					const target = {
						person: data.persons,
						family: data.families,
						place: data.places,
						event: data.events,
						media: data.media,
						note: data.notes
					}[r.kind] as Map<string, unknown> | undefined;
					if (target) target.set(r.id, r.data);
				}
				this.graph = buildGraph(data);
				this.loaded = true;
				this.scheduleIndex();
			})
		);
	}

	private scheduleIndex() {
		if (this.indexTimer) clearTimeout(this.indexTimer);
		this.indexTimer = setTimeout(() => {
			this.index = createIndex(buildDocs(this.graph));
		}, this.index ? 250 : 0);
	}

	close() {
		this.subs.forEach((s) => s.unsubscribe());
		this.subs = [];
		this.id = null;
		this.tree = null;
		this.index = null;
		this.graph = buildGraph(emptyTreeData());
	}
}

export const current = new TreeState();

export type MutateOptions = { message?: string; undo?: boolean; silent?: boolean; suggestionNote?: string };

// Single entry point for edits: writers commit (with undo), readers produce a suggestion.
export async function mutate(changes: Change[], opts: MutateOptions = {}): Promise<boolean> {
	const tree = current.tree;
	const real = changes.filter((c) => Object.keys(c.patch).length);
	if (!tree || !real.length) return false;
	if (tree.role === 'reader') {
		const ops = await makeOps(real);
		await db.suggestionOutbox.add({ treeId: tree.id, id: ulid(), ops, message: opts.suggestionNote ?? opts.message, createdAt: Date.now() });
		toast.success(m.suggestion_queued());
		return true;
	}
	const res = await commit(tree.id, real);
	if (opts.silent) return true;
	if (opts.undo !== false) {
		toast.success(opts.message ?? m.saved(), {
			action: {
				label: m.undo(),
				onClick: () => void commit(tree.id, res.inverse).then(() => toast(m.undone()))
			}
		});
	} else if (opts.message) toast.success(opts.message);
	return true;
}
