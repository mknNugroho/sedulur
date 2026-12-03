import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getMediaBucket, requireAuth, requireRole } from '#lib/server/db.js';

const ALLOWED_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_BYTES = 5 * 1024 * 1024;

function objectKey(treeId: string, mediaId: string, variant: string | null): string {
	return variant === 'thumb' ? `${treeId}/${mediaId}.thumb` : `${treeId}/${mediaId}`;
}

export const GET: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event);
	const { treeId, mediaId } = event.params;
	await requireRole(db, treeId, session.email, ['owner', 'writer', 'reader']);

	const bucket = await getMediaBucket(event);
	if (!bucket) error(404, 'media_not_configured');

	const obj = await bucket.get(objectKey(treeId, mediaId, event.url.searchParams.get('variant')));
	if (!obj) error(404, 'not_found');

	return new Response(obj.body, {
		headers: {
			'content-type': obj.httpMetadata?.contentType ?? 'image/webp',
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};

export const PUT: RequestHandler = async (event) => {
	const { session, db } = await requireAuth(event, true);
	const { treeId, mediaId } = event.params;
	await requireRole(db, treeId, session.email, ['owner', 'writer']);

	const bucket = await getMediaBucket(event);
	if (!bucket) return json({ error: 'media_not_configured' }, { status: 501 });

	const contentType = event.request.headers.get('content-type') ?? '';
	if (!ALLOWED_MIMES.has(contentType)) error(400, 'invalid_mime');

	const buf = await event.request.arrayBuffer();
	if (!buf.byteLength || buf.byteLength > MAX_BYTES) error(400, 'invalid_size');

	await bucket.put(objectKey(treeId, mediaId, event.url.searchParams.get('variant')), buf, {
		httpMetadata: { contentType }
	});
	return json({ ok: true });
};
