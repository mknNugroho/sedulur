import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { allowGeoRequest, cached, nominatimReverse } from '#lib/server/geo.js';

export const GET: RequestHandler = async (event) => {
	if (!allowGeoRequest(event)) return json({ results: [] }, { status: 429 });
	const lat = Number(event.url.searchParams.get('lat'));
	const lng = Number(event.url.searchParams.get('lng'));
	const lang = event.url.searchParams.get('lang') === 'en' ? 'en' : 'id';
	if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json({ results: [] }, { status: 400 });
	return cached(event, `r/${lang}/${lat.toFixed(4)},${lng.toFixed(4)}`, () => nominatimReverse(lat, lng, lang));
};
