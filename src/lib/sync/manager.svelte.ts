import { liveQuery } from 'dexie';
import { db } from '#lib/db/db.js';
import { auth, AuthError } from '#lib/stores/auth.svelte.js';
import { settings } from '#lib/stores/settings.svelte.js';
import { syncTree, type SyncReport } from './engine';
import { uploadPendingMedia } from './media';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline' | 'local';

const DEBOUNCE_MS = 5_000;
const INTERVAL_MS = 120_000;

class SyncManager {
	treeId = $state<string | null>(null);
	status = $state<SyncStatus>('idle');
	pending = $state(0);
	lastSyncAt = $state<number | null>(null);
	error = $state<string | null>(null);
	lastReport = $state<SyncReport | null>(null);

	private timer: ReturnType<typeof setTimeout> | null = null;
	private interval: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;
	private again = false;
	private sub: { unsubscribe(): void } | null = null;
	private listening = false;

	attach(treeId: string | null) {
		if (this.treeId === treeId) return;
		this.treeId = treeId;
		this.sub?.unsubscribe();
		this.sub = null;
		this.error = null;
		if (!treeId) return;
		this.sub = liveQuery(async () => {
			const tree = await db.trees.get(treeId);
			const outbox = await db.outbox.where('treeId').equals(treeId).count();
			const sugg = await db.suggestionOutbox.where('treeId').equals(treeId).count();
			return { tree, pending: outbox + sugg };
		}).subscribe(({ tree, pending }) => {
			const grew = pending > this.pending;
			this.pending = pending;
			this.lastSyncAt = tree?.lastSyncAt ?? null;
			if (tree?.role === 'local') this.status = 'local';
			else if (this.status === 'local') this.status = 'idle';
			if (grew) this.schedule();
		});
		this.listen();
		this.schedule(300);
	}

	private listen() {
		if (this.listening || typeof window === 'undefined') return;
		this.listening = true;
		window.addEventListener('online', () => this.schedule(500));
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') this.schedule(500);
		});
		this.interval = setInterval(() => {
			if (document.visibilityState === 'visible') this.schedule(0);
		}, INTERVAL_MS);
	}

	schedule(delay = DEBOUNCE_MS) {
		if (!settings.autoSync) return;
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.syncNow(), delay);
	}

	async syncNow(): Promise<void> {
		const treeId = this.treeId;
		if (!treeId) return;
		if (this.running) {
			this.again = true;
			return this.running;
		}
		const tree = await db.trees.get(treeId);
		if (!tree || tree.role === 'local') {
			this.status = 'local';
			return;
		}
		if (!navigator.onLine) {
			this.status = 'offline';
			return;
		}
		if (auth.status !== 'signed-in') return;
		this.status = 'syncing';
		this.running = (async () => {
			try {
				this.lastReport = await syncTree(treeId);
				const fresh = await db.trees.get(treeId);
				if (fresh) await uploadPendingMedia(fresh, settings.photosWifiOnly);
				this.error = null;
				this.status = 'idle';
			} catch (e) {
				this.status = navigator.onLine ? 'error' : 'offline';
				this.error = e instanceof AuthError ? 'auth' : e instanceof Error ? e.message : String(e);
			} finally {
				this.running = null;
			}
		})();
		await this.running;
		if (this.again) {
			this.again = false;
			return this.syncNow();
		}
	}

	stop() {
		if (this.interval) clearInterval(this.interval);
		this.sub?.unsubscribe();
	}
}

export const sync = new SyncManager();
