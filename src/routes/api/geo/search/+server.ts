import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { allowGeoRequest, cached, searchPlaces, type Bias } from '#lib/server/geo.js';

export const GET: RequestHandler = async (event) => {
	if (!allowGeoRequest(event)) return json({ results: [] }, { status: 429 });
	const sp = event.url.searchParams;
	const q = (sp.get('q') ?? '').trim().slice(0, 120);
	const lang = sp.get('lang') === 'en' ? 'en' : 'id';
	if (q.length < 3) return json({ results: [] });
	const lat = Number(sp.get('lat'));
	const lng = Number(sp.get('lng'));
	const bias: Bias | undefined = sp.has('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat: +lat.toFixed(1), lng: +lng.toFixed(1) } : undefined;
	const key = `s3/${lang}/${bias ? `${bias.lat},${bias.lng}/` : ''}${encodeURIComponent(q.toLowerCase())}`;
	return cached(event, key, () => searchPlaces(q, lang, bias));
};
