<script lang="ts" module>
	export type MapPoint = { id: string; lat: number; lng: number; label: string; kind: string };
</script>

<script lang="ts">
	import { loadMapLibre } from '#lib/geo/maplibre.js';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import type { Map as MlMap, GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import { INDONESIA_CENTER, MAP_STYLE } from '#lib/geo/geo.js';
	import { cn } from '#lib/utils.js';

	let {
		points,
		selected = null,
		onselect,
		class: className = ''
	}: { points: MapPoint[]; selected?: string | null; onselect?: (id: string) => void; class?: string } = $props();

	let el: HTMLDivElement;
	let map: MlMap | null = null;
	let ready = $state(false);

	const KIND_COLORS: Record<string, string> = {
		grave: '#57534e',
		home: '#0284c7',
		birthplace: '#16a34a',
		school: '#ca8a04',
		work: '#9333ea',
		mosque: '#0f766e',
		other: '#e11d48'
	};

	function geojson(list: MapPoint[]) {
		return {
			type: 'FeatureCollection' as const,
			features: list.map((p) => ({
				type: 'Feature' as const,
				properties: { id: p.id, label: p.label, color: KIND_COLORS[p.kind] ?? KIND_COLORS.other },
				geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] }
			}))
		};
	}

	function fit(list: MapPoint[]) {
		if (!map || !list.length) return;
		if (list.length === 1) {
			map.easeTo({ center: [list[0].lng, list[0].lat], zoom: 13 });
			return;
		}
		const lngs = list.map((p) => p.lng);
		const lats = list.map((p) => p.lat);
		map.fitBounds(
			[
				[Math.min(...lngs), Math.min(...lats)],
				[Math.max(...lngs), Math.max(...lats)]
			],
			{ padding: 60, maxZoom: 14, duration: 0 }
		);
	}

	onMount(() => {
		let disposed = false;
		void loadMapLibre().then((maplibregl) => {
			if (disposed) return;
			const mp = new maplibregl.Map({ container: el, style: MAP_STYLE, center: INDONESIA_CENTER, zoom: 4, attributionControl: { compact: true } });
			map = mp;
			mp.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
			mp.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right');
			mp.on('load', () => {
				if (!map) return;
				map.addSource('pts', { type: 'geojson', data: geojson(points), cluster: true, clusterRadius: 40, clusterMaxZoom: 14 });
				map.addLayer({ id: 'clusters', type: 'circle', source: 'pts', filter: ['has', 'point_count'], paint: { 'circle-color': '#1c1917', 'circle-opacity': 0.85, 'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 26] } });
				map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'pts', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#fff' } });
				map.addLayer({ id: 'pt', type: 'circle', source: 'pts', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['get', 'color'], 'circle-radius': 8, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
				map.addLayer({ id: 'pt-label', type: 'symbol', source: 'pts', filter: ['!', ['has', 'point_count']], minzoom: 11, layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#1c1917', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
				map.on('click', 'clusters', async (e: MapMouseEvent & { features?: { properties: Record<string, unknown>; geometry: unknown }[] }) => {
					const f = e.features?.[0];
					if (!f || !map) return;
					const src = map.getSource('pts') as GeoJSONSource;
					const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id as number);
					map.easeTo({ center: (f.geometry as { coordinates: [number, number] }).coordinates, zoom });
				});
				map.on('click', 'pt', (e: MapMouseEvent & { features?: { properties: Record<string, unknown> }[] }) => {
					const id = e.features?.[0]?.properties.id as string | undefined;
					if (id) onselect?.(id);
				});
				for (const layer of ['clusters', 'pt']) {
					map.on('mouseenter', layer, () => map && (map.getCanvas().style.cursor = 'pointer'));
					map.on('mouseleave', layer, () => map && (map.getCanvas().style.cursor = ''));
				}
				fit(points);
				ready = true;
			});
		});
		return () => {
			disposed = true;
			map?.remove();
			map = null;
		};
	});

	let lastCount = -1;
	$effect(() => {
		const list = points;
		if (!ready || !map) return;
		(map.getSource('pts') as GeoJSONSource | undefined)?.setData(geojson(list));
		if (lastCount !== list.length) fit(list);
		lastCount = list.length;
	});

	$effect(() => {
		if (!ready || !map || !selected) return;
		const p = points.find((x) => x.id === selected);
		if (p) map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 13) });
	});
</script>

<div bind:this={el} class={cn('h-full w-full overflow-hidden rounded-lg', className)}></div>
