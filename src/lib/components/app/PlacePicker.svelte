<script lang="ts">
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Plus from '@lucide/svelte/icons/plus';
	import Globe from '@lucide/svelte/icons/globe';
	import X from '@lucide/svelte/icons/x';
	import { current } from '#lib/stores/tree.svelte.js';
	import { search } from '#lib/search/search.js';
	import { geocode, type GeoResult } from '#lib/geo/geo.js';
	import { placeLabel } from '#lib/format.js';
	import type { Place } from '#lib/model/types.js';
	import PlaceForm from './PlaceForm.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let { value = $bindable(), kind = 'other' }: { value?: string; kind?: Place['kind'] } = $props();

	let open = $state(false);
	let query = $state('');
	let geo = $state<GeoResult[]>([]);
	let geoLoading = $state(false);
	let formOpen = $state(false);
	let formInitial = $state<Partial<Place>>({});
	let ctrl: AbortController | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	const local = $derived.by(() => {
		const g = current.graph;
		if (!query.trim()) return [...g.places.values()].slice(0, 20);
		if (!current.index) return [];
		return search(current.index, query, { type: 'place', limit: 20 })
			.map((h) => g.places.get(h.id))
			.filter((p): p is Place => !!p);
	});
	const selected = $derived(value ? current.graph.places.get(value) : undefined);

	$effect(() => {
		const q = query.trim();
		if (timer) clearTimeout(timer);
		geo = [];
		if (q.length < 3) return;
		timer = setTimeout(async () => {
			ctrl?.abort();
			ctrl = new AbortController();
			geoLoading = true;
			try {
				geo = await geocode(q, ctrl.signal);
			} catch {
				geo = [];
			} finally {
				geoLoading = false;
			}
		}, 450);
	});

	function create(initial: Partial<Place>) {
		formInitial = { kind, ...initial };
		open = false;
		formOpen = true;
	}
</script>

<div class="flex gap-1">
	<Popover.Root bind:open>
		<Popover.Trigger class="min-w-0 flex-1">
			{#snippet child({ props })}
				<Button {...props} variant="outline" class="w-full min-w-0 flex-1 justify-between font-normal" role="combobox" aria-expanded={open}>
					<span class="flex min-w-0 items-center gap-2">
						<MapPin class="opacity-60" />
						<span class="truncate">{selected ? placeLabel(selected) : m.pick_place()}</span>
					</span>
					<ChevronsUpDown class="opacity-50" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-(--bits-popover-anchor-width) min-w-64 max-w-[calc(100vw-1.5rem)] p-0 sm:min-w-80" align="start">
			<Command.Root shouldFilter={false}>
				<Command.Input bind:value={query} enterkeyhint="search" autocomplete="off" placeholder={m.search_place()} />
				<Command.List>
					{#if local.length}
						<Command.Group heading={m.saved_places()}>
							{#each local as p (p.id)}
								<Command.Item
									value={`l:${p.id}`}
									onSelect={() => {
										value = p.id;
										open = false;
									}}
								>
									<MapPin />
									<span class="truncate">{placeLabel(p)}</span>
								</Command.Item>
							{/each}
						</Command.Group>
					{/if}
					{#if geo.length || geoLoading}
						<Command.Group heading={geoLoading ? m.searching_map() : m.map_results()}>
							{#each geo as r, i (i)}
								<Command.Item value={`g:${i}`} onSelect={() => create({ name: r.name, address: r.label, lat: r.lat, lng: r.lng, adminArea: r.adminArea })}>
									<Globe />
									<span class="truncate">{r.label}</span>
								</Command.Item>
							{/each}
						</Command.Group>
					{/if}
					<Command.Group>
						<Command.Item value="new" onSelect={() => create({ name: query.trim() })}>
							<Plus />
							{query.trim() ? m.add_place_named({ name: query.trim() }) : m.add_new_place()}
						</Command.Item>
					</Command.Group>
				</Command.List>
			</Command.Root>
		</Popover.Content>
	</Popover.Root>
	{#if value}
		<Button variant="ghost" size="icon" aria-label={m.clear()} onclick={() => (value = undefined)}><X /></Button>
	{/if}
</div>

<PlaceForm bind:open={formOpen} initial={formInitial} onsaved={(p) => (value = p.id)} />
