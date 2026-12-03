import { db } from '#lib/db/db.js';
import { commit } from '#lib/db/ops.js';
import type { Media, Tree } from '#lib/model/types.js';

const urlCache = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();

export type Variant = 'full' | 'thumb';

const key = (treeId: string, mediaId: string, v: Variant) => `${treeId}:${mediaId}:${v}`;

async function encode(bitmap: ImageBitmap, max: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
	const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
	const width = Math.round(bitmap.width * scale);
	const height = Math.round(bitmap.height * scale);
	const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
	const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	ctx.drawImage(bitmap, 0, 0, width, height);
	const toBlob = (type: string) =>
		canvas instanceof HTMLCanvasElement
			? new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, quality))
			: canvas.convertToBlob({ type, quality });
	let blob = await toBlob('image/webp');
	// Safari silently falls back to PNG for WebP; JPEG is much smaller than that.
	if (blob.type !== 'image/webp') blob = await toBlob('image/jpeg');
	return { blob, width, height };
}

export async function preparePhoto(file: File): Promise<{ full: Blob; thumb: Blob; width: number; height: number }> {
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
	const full = await encode(bitmap, 1600, 0.82);
	const thumb = await encode(bitmap, 320, 0.75);
	bitmap.close();
	return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height };
}

export async function cacheMediaBlobs(treeId: string, mediaId: string, full: Blob, thumb: Blob) {
	const at = Date.now();
	await db.mediaCache.bulkPut([
		{ key: key(treeId, mediaId, 'full'), blob: full, at },
		{ key: key(treeId, mediaId, 'thumb'), blob: thumb, at }
	]);
}

export async function mediaUrl(treeId: string, m: Media | undefined, variant: Variant = 'thumb'): Promise<string | null> {
	if (!m) return null;
	const k = key(treeId, m.id, variant);
	const hit = urlCache.get(k);
	if (hit) return hit;
	let p = inflight.get(k);
	if (!p) {
		p = (async () => {
			const cached = await db.mediaCache.get(k);
			let blob = cached?.blob;
			if (!blob && m.driveFileId === 'r2') {
				try {
					const res = await fetch(`/api/trees/${encodeURIComponent(treeId)}/media/${encodeURIComponent(m.id)}?variant=${variant}`);
					if (res.ok) {
						blob = await res.blob();
						await db.mediaCache.put({ key: k, blob, at: Date.now() });
					}
				} catch {
					return null;
				}
			}
			if (!blob) return null;
			const url = URL.createObjectURL(blob);
			urlCache.set(k, url);
			return url;
		})().finally(() => inflight.delete(k));
		inflight.set(k, p);
	}
	return p;
}

function onMeteredConnection(): boolean {
	const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
	return !!c && (c.type === 'cellular' || !!c.saveData);
}

export async function uploadPendingMedia(tree: Tree, wifiOnly: boolean): Promise<number> {
	if (tree.role === 'reader' || tree.role === 'local') return 0;
	if (wifiOnly && onMeteredConnection()) return 0;
	const rows = await db.entities.where('[treeId+kind]').equals([tree.id, 'media']).toArray();
	let n = 0;
	for (const r of rows) {
		const m = r.data as Media;
		if (r.deleted || m.driveFileId) continue;
		const full = await db.mediaCache.get(key(tree.id, m.id, 'full'));
		const thumb = await db.mediaCache.get(key(tree.id, m.id, 'thumb'));
		if (!full) continue;
		const fullRes = await fetch(`/api/trees/${encodeURIComponent(tree.id)}/media/${encodeURIComponent(m.id)}`, {
			method: 'PUT',
			headers: { 'content-type': full.blob.type || 'image/webp' },
			body: full.blob
		});
		if (fullRes.status === 501) break;
		if (!fullRes.ok) continue;
		if (thumb) {
			await fetch(`/api/trees/${encodeURIComponent(tree.id)}/media/${encodeURIComponent(m.id)}?variant=thumb`, {
				method: 'PUT',
				headers: { 'content-type': thumb.blob.type || 'image/webp' },
				body: thumb.blob
			});
		}
		await commit(tree.id, [{ kind: 'media', id: m.id, patch: { driveFileId: 'r2', thumbDriveFileId: 'r2' } }]);
		n++;
	}
	return n;
}

export async function deleteMediaFiles(_m: Media) {
	// Media cleanup in R2 can be handled asynchronously if needed.
}
