import type { RequestEvent } from '@sveltejs/kit';

export type GeoResult = {
	name: string;
	label: string;
	lat: number;
	lng: number;
	adminArea: { village?: string; district?: string; regency?: string; province?: string; country?: string };
};

const UA = 'Sedulur/1.0 (family tree web app)';
const TTL = 60 * 60 * 24 * 30;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const buckets = new Map<string, { count: number; resetAt: number }>();

export function allowGeoRequest(event: RequestEvent): boolean {
	if (event.request.headers.get('sec-fetch-site') === 'cross-site') return false;
	const ip = event.request.headers.get('cf-connecting-ip') ?? event.getClientAddress();
	const now = Date.now();
	const cur = buckets.get(ip);
	if (!cur || cur.resetAt <= now) {
		if (buckets.size > 5000) buckets.clear();
		buckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
		return true;
	}
	if (cur.count >= RATE_MAX) return false;
	cur.count++;
	return true;
}

export async function cached(event: RequestEvent, cacheKey: string, load: () => Promise<GeoResult[]>): Promise<Response> {
	const cache = event.platform?.caches?.default;
	const req = new Request(`https://geo-cache.sedulur.internal/${cacheKey}`);
	if (cache) {
		const hit = await cache.match(req);
		if (hit) return new Response(hit.body, hit);
	}
	let results: GeoResult[] = [];
	let status = 200;
	try {
		results = await load();
	} catch {
		status = 502;
	}
	const res = new Response(JSON.stringify({ results }), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': status === 200 ? `public, max-age=${TTL}` : 'no-store' }
	});
	if (cache && status === 200 && results.length) event.platform?.ctx?.waitUntil(cache.put(req, res.clone()));
	return res;
}

type PhotonFeature = {
	geometry: { coordinates: [number, number] };
	properties: Record<string, string | undefined>;
};

export type Bias = { lat: number; lng: number };

export async function photonSearch(q: string, lang: string, bias: Bias = { lat: -2.5, lng: 118 }): Promise<GeoResult[]> {
	const params = new URLSearchParams({ q, limit: '15', lat: String(bias.lat), lon: String(bias.lng), location_bias_scale: '0.1' });
	if (lang === 'en') params.set('lang', 'en');
	const res = await fetch(`https://photon.komoot.io/api/?${params}`, { headers: { 'user-agent': UA } });
	if (!res.ok) throw new Error(`photon ${res.status}`);
	const body = (await res.json()) as { features: PhotonFeature[] };
	return body.features.map((f) => {
		const p = f.properties;
		const name = p.name ?? p.street ?? p.city ?? '';
		const isRegion = ['city', 'county', 'town'].includes(p.type ?? '');
		const adminArea = {
			village: p.district ?? p.locality,
			district: p.city && p.county ? p.city : undefined,
			regency: p.county ?? p.city ?? (isRegion ? name : undefined),
			province: p.state,
			country: p.country
		};
		const label = [name, adminArea.village, adminArea.regency, adminArea.province, p.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
		return { name, label, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], adminArea };
	});
}

type NominatimItem = {
	lat: string;
	lon: string;
	name?: string;
	display_name: string;
	address?: Record<string, string | undefined>;
};

function fromNominatim(it: NominatimItem): GeoResult {
	const a = it.address ?? {};
	return {
		name: it.name || a.village || a.suburb || a.town || a.city || it.display_name.split(',')[0],
		label: it.display_name,
		lat: Number(it.lat),
		lng: Number(it.lon),
		adminArea: {
			village: a.village ?? a.suburb ?? a.hamlet ?? a.neighbourhood,
			district: a.city_district ?? a.municipality ?? a.subdistrict,
			regency: a.county ?? a.city ?? a.town ?? a.regency,
			province: a.state ?? a.province,
			country: a.country
		}
	};
}

export async function nominatimSearch(q: string, lang: string, countrycodes?: string): Promise<GeoResult[]> {
	const params = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '8', 'accept-language': lang });
	if (countrycodes) params.set('countrycodes', countrycodes);
	const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { 'user-agent': UA } });
	if (!res.ok) throw new Error(`nominatim ${res.status}`);
	return ((await res.json()) as NominatimItem[]).map(fromNominatim);
}

export async function nominatimReverse(lat: number, lng: number, lang: string): Promise<GeoResult[]> {
	const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', addressdetails: '1', zoom: '16', 'accept-language': lang });
	const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { 'user-agent': UA } });
	if (!res.ok) throw new Error(`nominatim ${res.status}`);
	const it = (await res.json()) as NominatimItem & { error?: string };
	return it.error ? [] : [fromNominatim(it)];
}

const isIndonesia = (r: GeoResult) => /^indonesia$/i.test(r.adminArea.country ?? '');

// Most places in a family tree are in Indonesia, so local matches come first and
// foreign ones only fill the remaining slots.
export function rankResults(results: GeoResult[], limit = 8): GeoResult[] {
	const seen = new Set<string>();
	const unique = results.filter((r) => {
		const k = r.label.toLowerCase();
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
	return [...unique.filter(isIndonesia), ...unique.filter((r) => !isIndonesia(r))].slice(0, limit);
}

export async function searchPlaces(q: string, lang: string, bias?: Bias): Promise<GeoResult[]> {
	let photon: GeoResult[] = [];
	try {
		photon = await photonSearch(q, lang, bias);
	} catch {
		// Photon is best-effort; Nominatim below covers it.
	}
	if (photon.filter(isIndonesia).length >= 3) return rankResults(photon);
	const local = await nominatimSearch(q, lang, 'id').catch(() => [] as GeoResult[]);
	return rankResults([...local, ...photon]);
}
