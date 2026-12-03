<script lang="ts">
	import { loadMapLibre } from '#lib/geo/maplibre.js';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import type { Map as MlMap, Marker } from 'maplibre-gl';
	import { onMount, untrack } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import LocateFixed from '@lucide/svelte/icons/locate-fixed';
	import Search from '@lucide/svelte/icons/search';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import X from '@lucide/svelte/icons/x';
	import { currentPosition, geocode, INDONESIA_CENTER, MAP_STYLE, type GeoResult } from '#lib/geo/geo.js';
	import { toast } from 'svelte-sonner';
	import { m } from '#lib/paraglide/messages.js';

	let {
		lat = $bindable(),
		lng = $bindable(),
		onpick,
		initialQuery = ''
	}: { lat?: number; lng?: number; onpick?: (lat: number, lng: number, result?: GeoResult) => void; initialQuery?: string } = $props();

	let el: HTMLDivElement;
	let map: MlMap | null = null;
	let marker: Marker | null = null;
	let locating = $state(false);

	let query = $state(untrack(() => initialQuery));
	let results = $state<GeoResult[]>([]);
	let searching = $state(false);
	let showResults = $state(false);
	let searched = $state(false);
	let ctrl: AbortController | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function setPin(la: number, ln: number, zoom?: number) {
		lat = +la.toFixed(6);
		lng = +ln.toFixed(6);
		if (map && marker) {
			marker.setLngLat([lng, lat]);
			if (!marker.getElement().isConnected) marker.addTo(map);
			if (zoom) map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), zoom), duration: 600 });
		}
	}

	function runSearch(q: string) {
		clearTimeout(timer);
		ctrl?.abort();
		if (q.trim().length < 3) {
			results = [];
			searching = false;
			searched = false;
			return;
		}
		searching = true;
		timer = setTimeout(async () => {
			ctrl = new AbortController();
			const center = map && map.getZoom() > 7 ? map.getCenter() : undefined;
			try {
				results = await geocode(q.trim(), ctrl.signal, center ? { lat: center.lat, lng: center.lng } : undefined);
				searched = true;
				showResults = true;
			} catch {
				// aborted by a newer keystroke
			} finally {
				searching = false;
			}
		}, 400);
	}

	function choose(r: GeoResult) {
		showResults = false;
		query = r.name;
		setPin(r.lat, r.lng, 16);
		onpick?.(r.lat, r.lng, r);
	}

	onMount(() => {
		let disposed = false;
		let observer: ResizeObserver | undefined;
		void loadMapLibre().then((maplibregl) => {
			if (disposed) return;
			const has = lat !== undefined && lng !== undefined;
			const mp = new maplibregl.Map({
				container: el,
				style: MAP_STYLE,
				center: has ? [lng!, lat!] : INDONESIA_CENTER,
				zoom: has ? 15 : 4,
				attributionControl: { compact: true }
			});
			map = mp;
			mp.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
			const mk = new maplibregl.Marker({ draggable: true, color: '#e11d48' });
			marker = mk;
			if (has) mk.setLngLat([lng!, lat!]).addTo(mp);
			mk.on('dragend', () => {
				const p = mk.getLngLat();
				setPin(p.lat, p.lng);
				onpick?.(lat!, lng!);
			});
			mp.on('click', (e) => {
				showResults = false;
				setPin(e.lngLat.lat, e.lngLat.lng);
				onpick?.(lat!, lng!);
			});
			// The map often mounts inside an opening sheet, before it has its final size.
			observer = new ResizeObserver(() => mp.resize());
			observer.observe(el);
		});
		if (initialQuery.trim().length >= 3 && lat === undefined) runSearch(initialQuery);
		return () => {
			disposed = true;
			clearTimeout(timer);
			ctrl?.abort();
			observer?.disconnect();
			map?.remove();
		};
	});

	$effect(() => {
		const la = lat;
		const ln = lng;
		if (!map || !marker || la === undefined || ln === undefined || !Number.isFinite(la) || !Number.isFinite(ln)) return;
		const cur = marker.getLngLat();
		const connected = marker.getElement().isConnected;
		if (!connected || Math.abs(cur.lat - la) > 1e-6 || Math.abs(cur.lng - ln) > 1e-6) {
			marker.setLngLat([ln, la]);
			if (!connected) marker.addTo(map);
			map.easeTo({ center: [ln, la], zoom: Math.max(map.getZoom(), 15), duration: 400 });
		}
	});

	async function locate() {
		locating = true;
		try {
			const p = await currentPosition();
			setPin(p.lat, p.lng, 17);
			onpick?.(lat!, lng!);
			toast.success(m.gps_ok({ accuracy: Math.round(p.accuracy) }));
		} catch {
			toast.error(m.gps_failed());
		} finally {
			locating = false;
		}
	}
</script>

<div class="space-y-1.5">
	<div class="relative h-72 overflow-hidden rounded-lg border sm:h-80">
		<div bind:this={el} class="h-full w-full"></div>

		<div class="absolute inset-x-2 top-2 z-10">
			<div class="flex h-10 items-center gap-2 rounded-lg border bg-background/95 px-3 shadow-md backdrop-blur">
				{#if searching}<Spinner class="size-4 shrink-0 text-muted-foreground" />{:else}<Search class="size-4 shrink-0 text-muted-foreground" />{/if}
				<input
					type="search"
					class="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm [&::-webkit-search-cancel-button]:hidden"
					placeholder={m.search_place()}
					aria-label={m.search_place()}
					autocomplete="off"
					autocapitalize="words"
					enterkeyhint="search"
					bind:value={query}
					oninput={() => runSearch(query)}
					onfocus={() => results.length && (showResults = true)}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							if (results[0]) choose(results[0]);
						} else if (e.key === 'Escape') showResults = false;
					}}
				/>
				{#if query}
					<button
						type="button"
						class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent"
						aria-label={m.clear()}
						onclick={() => {
							query = '';
							runSearch('');
							showResults = false;
						}}><X class="size-4" /></button
					>
				{/if}
			</div>
			{#if showResults && (results.length || searched)}
				<ul class="mt-1 max-h-48 overflow-y-auto overscroll-contain rounded-lg border bg-background py-1 shadow-lg">
					{#each results as r, i (i)}
						<li>
							<button type="button" class="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none" onclick={() => choose(r)}>
								<MapPin class="mt-0.5 size-4 shrink-0 text-rose-500" />
								<span class="min-w-0">
									<span class="block truncate text-sm font-medium">{r.name}</span>
									<span class="block truncate text-xs text-muted-foreground">{r.label}</span>
								</span>
							</button>
						</li>
					{:else}
						<li class="px-3 py-2 text-sm text-muted-foreground">{m.no_results_map()}</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="min-w-0 flex-1 text-xs text-muted-foreground">
			{#if lat !== undefined && lng !== undefined}<span class="tabular-nums font-medium text-foreground">{lat.toFixed(5)}, {lng.toFixed(5)}</span> · {/if}{m.map_pick_hint()}
		</p>
		<Button type="button" size="sm" variant="outline" class="shrink-0" onclick={locate} disabled={locating}>
			{#if locating}<Spinner />{:else}<LocateFixed />{/if}
			{locating ? m.locating() : m.use_my_location()}
		</Button>
	</div>
</div>
