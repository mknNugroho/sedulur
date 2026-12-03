import type { AdminArea } from '#lib/model/types.js';
import { loc } from '#lib/i18n.js';

export type GeoResult = { name: string; label: string; lat: number; lng: number; adminArea: AdminArea };

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const INDONESIA_CENTER: [number, number] = [117.5, -2.5];

export async function geocode(q: string, signal?: AbortSignal, near?: { lat: number; lng: number }): Promise<GeoResult[]> {
	const bias = near ? `&lat=${near.lat.toFixed(1)}&lng=${near.lng.toFixed(1)}` : '';
	const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}&lang=${loc()}${bias}`, { signal });
	if (!res.ok) return [];
	return ((await res.json()) as { results: GeoResult[] }).results;
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeoResult | null> {
	try {
		const res = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}&lang=${loc()}`);
		if (!res.ok) return null;
		return ((await res.json()) as { results: GeoResult[] }).results[0] ?? null;
	} catch {
		return null;
	}
}

export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) return reject(new Error('unsupported'));
		navigator.geolocation.getCurrentPosition(
			(p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
			reject,
			{ enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 }
		);
	});
}

export function directionsUrl(lat: number, lng: number): string {
	return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
