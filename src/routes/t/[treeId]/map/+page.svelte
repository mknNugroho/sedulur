<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import Search from '@lucide/svelte/icons/search';
	import * as Item from '#lib/components/ui/item/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import Navigation from '@lucide/svelte/icons/navigation';
	import MapPinned from '@lucide/svelte/icons/map-pinned';
	import Plus from '@lucide/svelte/icons/plus';
	import List from '@lucide/svelte/icons/list';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import MapView, { type MapPoint } from '#lib/components/app/MapView.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import PlacePhotos from '#lib/components/app/PlacePhotos.svelte';
	import { current } from '#lib/stores/tree.svelte.js';
	import { placeUsage } from '#lib/model/graph.js';
	import { fullName } from '#lib/model/names.js';
	import { PLACE_KINDS, placeKindLabel, placeLabel } from '#lib/format.js';
	import { directionsUrl } from '#lib/geo/geo.js';
	import { m } from '#lib/paraglide/messages.js';

	const KIND_DOT: Record<string, string> = {
		grave: 'bg-[#57534e]',
		home: 'bg-[#0284c7]',
		birthplace: 'bg-[#16a34a]',
		school: 'bg-[#ca8a04]',
		work: 'bg-[#9333ea]',
		mosque: 'bg-[#0f766e]',
		other: 'bg-[#e11d48]'
	};

	let kinds = $state<string[]>([...PLACE_KINDS]);
	let selected = $state<string | null>(null);
	let listOpen = $state(false);
	let listQuery = $state('');
	let filtersOpen = $state(false);
	const g = $derived(current.graph);
	const pinnedPlaces = $derived(
		[...g.places.values()].filter((p) => p.lat !== undefined && p.lng !== undefined)
	);
	const matchingPlaces = $derived(
		pinnedPlaces.filter((p) => kinds.includes(p.kind)).sort((a, b) => a.name.localeCompare(b.name))
	);
	const listedPlaces = $derived.by(() => {
		const q = listQuery.trim().toLowerCase();
		if (!q) return matchingPlaces;
		return matchingPlaces.filter(
			(p) =>
				p.name.toLowerCase().includes(q) ||
				(p.address?.toLowerCase().includes(q) ?? false) ||
				placeKindLabel(p.kind).toLowerCase().includes(q)
		);
	});
	const points = $derived(
		matchingPlaces.map((p): MapPoint => ({ id: p.id, lat: p.lat!, lng: p.lng!, label: p.name, kind: p.kind }))
	);
	const place = $derived(selected ? g.places.get(selected) : undefined);
	const usage = $derived(place ? placeUsage(g, place.id) : []);
	const eventsHere = $derived(place ? [...g.events.values()].filter((e) => e.placeId === place.id) : []);
	const roleLabel = { birth: m.role_birth(), death: m.role_death(), burial: m.role_burial() };

	function toggleKind(k: string) {
		kinds = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k];
	}
</script>

<div class="flex h-[calc(100dvh-var(--header-h)-var(--bottom-nav-h))] flex-col">
	<div class="border-b px-3 py-2">
		<div class="flex flex-wrap items-center gap-2">
			<Button
				size="sm"
				variant={kinds.length < PLACE_KINDS.length ? 'secondary' : 'outline'}
				class="lg:hidden"
				aria-expanded={filtersOpen}
				onclick={() => (filtersOpen = !filtersOpen)}
			>
				<SlidersHorizontal />
				{m.filter()}{#if kinds.length < PLACE_KINDS.length} ({kinds.length}/{PLACE_KINDS.length}){/if}
			</Button>

			<div class="{filtersOpen ? 'flex' : 'hidden'} w-full flex-wrap gap-1.5 pt-1 lg:flex lg:w-auto lg:flex-1 lg:pt-0">
				{#each PLACE_KINDS as k (k)}
					{@const on = kinds.includes(k)}
					<button
						type="button"
						aria-pressed={on}
						onclick={() => toggleKind(k)}
						class="inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors {on
							? 'border-foreground/25 bg-accent text-foreground'
							: 'border-border text-muted-foreground opacity-65 hover:opacity-100'}"
					>
						<span class="size-2 shrink-0 rounded-full {KIND_DOT[k] ?? KIND_DOT.other}"></span>
						<span>{placeKindLabel(k)}</span>
					</button>
				{/each}
			</div>

			{#if pinnedPlaces.length}
				<Button
					size="sm"
					variant={listOpen ? 'secondary' : 'outline'}
					class="ml-auto shrink-0"
					aria-expanded={listOpen}
					onclick={() => (listOpen = !listOpen)}
				>
					<List />
					<span>{m.place_list()}</span>
					<span class="text-muted-foreground tabular-nums">({points.length})</span>
				</Button>
			{:else}
				<span class="ml-auto shrink-0 text-xs text-muted-foreground">{m.n_pins({ n: points.length })}</span>
			{/if}
		</div>
	</div>

	<div class="relative min-h-0 flex-1">
		{#if !pinnedPlaces.length}
			<Empty.Root class="m-4 w-auto sm:m-6 border">
				<Empty.Header>
					<Empty.Media variant="icon"><MapPinned /></Empty.Media>
					<Empty.Title>{m.no_pins()}</Empty.Title>
					<Empty.Description>{m.no_pins_desc()}</Empty.Description>
				</Empty.Header>
				<Empty.Content><Button href={`/t/${current.id}/places?new=1`}><Plus />{m.new_place()}</Button></Empty.Content>
			</Empty.Root>
		{:else}
			<MapView {points} {selected} onselect={(id) => (selected = id)} class="rounded-none" />
			{#if !points.length}
				<div class="pointer-events-none absolute inset-0 grid place-items-center p-4">
					<div class="pointer-events-auto space-y-2 rounded-xl border bg-background/95 p-4 text-center shadow-md backdrop-blur">
						<p class="text-sm font-medium">{m.no_matching_pins()}</p>
						<Button size="sm" variant="outline" onclick={() => (kinds = [...PLACE_KINDS])}>{m.show_all()}</Button>
					</div>
				</div>
			{/if}
		{/if}

		{#if listOpen && matchingPlaces.length}
			<div class="absolute inset-x-2 top-2 z-10 flex max-h-[60%] flex-col rounded-xl border bg-background/95 p-2 shadow-lg backdrop-blur sm:inset-x-auto sm:left-3 sm:w-80">
				<div class="mb-1.5 flex items-center justify-between px-2 py-1">
					<span class="text-xs font-medium text-muted-foreground">{m.place_list()} ({listedPlaces.length}{#if listQuery.trim()}/{matchingPlaces.length}{/if})</span>
					<Button size="icon-xs" variant="ghost" aria-label={m.close()} onclick={() => (listOpen = false)}><X /></Button>
				</div>
				<div class="mb-2 px-1">
					<InputGroup.Root class="h-8">
						<InputGroup.Addon><Search class="size-3.5" /></InputGroup.Addon>
						<InputGroup.Input
							type="search"
							bind:value={listQuery}
							placeholder={m.search_place()}
							aria-label={m.search_place()}
							class="text-sm [&::-webkit-search-cancel-button]:hidden"
						/>
						{#if listQuery}
							<InputGroup.Addon align="inline-end">
								<InputGroup.Button size="icon-xs" aria-label={m.clear()} onclick={() => (listQuery = '')}><X /></InputGroup.Button>
							</InputGroup.Addon>
						{/if}
					</InputGroup.Root>
				</div>
				<ul class="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
					{#each listedPlaces as mp (mp.id)}
						<li>
							<button
								type="button"
								onclick={() => {
									selected = mp.id;
									listOpen = false;
								}}
								class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted {selected === mp.id ? 'bg-accent font-medium' : ''}"
							>
								<span class="size-2.5 shrink-0 rounded-full {KIND_DOT[mp.kind] ?? KIND_DOT.other}"></span>
								<span class="min-w-0 flex-1">
									<span class="block truncate">{mp.name}</span>
									<span class="block truncate text-xs text-muted-foreground">{placeKindLabel(mp.kind)}{mp.address ? ` · ${mp.address}` : ''}</span>
								</span>
							</button>
						</li>
					{:else}
						<li class="px-2.5 py-4 text-center text-xs text-muted-foreground">{m.no_results()}</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if place}
			<div class="absolute inset-x-2 bottom-2 z-10 max-h-[55%] overflow-y-auto rounded-xl border bg-background p-4 shadow-lg sm:inset-x-auto sm:right-3 sm:bottom-3 sm:w-96">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<p class="font-semibold">{place.name}</p>
						<p class="text-xs text-muted-foreground">{placeKindLabel(place.kind)} · {place.address || placeLabel(place)}</p>
					</div>
					<Button size="icon" variant="ghost" class="-mt-2 -mr-2" aria-label={m.close()} onclick={() => (selected = null)}><X /></Button>
				</div>
				{#if place.note}
					<p class="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">{place.note}</p>
				{/if}
				<PlacePhotos placeId={place.id} compact />
				<div class="mt-2 flex gap-2">
					<Button size="sm" variant="outline" href={directionsUrl(place.lat!, place.lng!)} target="_blank" rel="noopener"><Navigation />{m.directions()}</Button>
					<Button size="sm" variant="ghost" href={`/t/${current.id}/places?id=${place.id}`}>{m.details()}</Button>
				</div>
				{#if usage.length || eventsHere.length}
					<Item.Group class="mt-3 gap-1">
						{#each usage as u, i (u.person.id + i)}
							<Item.Root size="xs">
								{#snippet child({ props })}
									<a href={`/t/${current.id}/p/${u.person.id}`} {...props}>
										<Item.Media><PersonAvatar person={u.person} class="size-7" /></Item.Media>
										<Item.Content><Item.Title>{fullName(u.person)}</Item.Title><Item.Description>{roleLabel[u.role]}</Item.Description></Item.Content>
									</a>
								{/snippet}
							</Item.Root>
						{/each}
						{#each eventsHere as e (e.id)}
							<p class="px-2 text-sm">{e.title}</p>
						{/each}
					</Item.Group>
				{/if}
			</div>
		{/if}
	</div>
</div>
