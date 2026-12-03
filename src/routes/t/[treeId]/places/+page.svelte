<script lang="ts">
	import * as Item from '#lib/components/ui/item/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import Search from '@lucide/svelte/icons/search';
	import Plus from '@lucide/svelte/icons/plus';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import MapPinOff from '@lucide/svelte/icons/map-pin-off';
	import Navigation from '@lucide/svelte/icons/navigation';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import PlaceForm from '#lib/components/app/PlaceForm.svelte';
	import PlacePhotos from '#lib/components/app/PlacePhotos.svelte';
	import PhotoUpload from '#lib/components/app/PhotoUpload.svelte';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { placeUsage } from '#lib/model/graph.js';
	import { fullName } from '#lib/model/names.js';
	import { search } from '#lib/search/search.js';
	import { placeKindLabel, placeLabel } from '#lib/format.js';
	import { directionsUrl } from '#lib/geo/geo.js';
	import { remove } from '#lib/db/plan.js';
	import type { Place } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	let query = $state('');
	let formOpen = $state(false);
	let editing = $state<Place | undefined>();
	let deleting = $state<Place | null>(null);
	const g = $derived(current.graph);
	const highlight = $derived(page.url.searchParams.get('id'));

	const list = $derived.by(() => {
		if (query.trim() && current.index) return search(current.index, query, { type: 'place', limit: 300 }).map((h) => g.places.get(h.id)!).filter(Boolean);
		const all = [...g.places.values()].sort((a, b) => a.name.localeCompare(b.name));
		if (highlight) {
			const i = all.findIndex((p) => p.id === highlight);
			if (i > 0) all.unshift(...all.splice(i, 1));
		}
		return all;
	});

	function edit(p?: Place) {
		editing = p;
		formOpen = true;
	}

	$effect(() => {
		if (page.url.searchParams.get('new') && current.canEdit) {
			edit();
			void goto(page.url.pathname, { replaceState: true, reset: false });
		}
	});

	async function del() {
		if (!deleting) return;
		const id = deleting.id;
		const changes = [remove('place', id)];
		for (const ph of g.media.values()) {
			if (ph.placeId === id && !ph.personIds.length) changes.push(remove('media', ph.id));
		}
		await mutate(changes, { message: m.place_deleted() });
		deleting = null;
	}
	const pinnedCount = $derived(list.filter((p) => p.lat !== undefined && p.lng !== undefined).length);
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">{m.nav_places()}</h1>
			{#if g.places.size}
				<p class="text-sm text-muted-foreground">{list.length} {m.nav_places().toLowerCase()} · {m.n_pins({ n: pinnedCount })}</p>
			{/if}
		</div>
		<Button onclick={() => edit()}><Plus />{m.new_place()}</Button>
	</div>
	<InputGroup.Root>
		<InputGroup.Addon><Search /></InputGroup.Addon>
		<InputGroup.Input bind:value={query} placeholder={m.search_place()} type="search" enterkeyhint="search" autocomplete="off" />
	</InputGroup.Root>
	{#if list.length}
		<Item.Group class="gap-2">
			{#each list as p (p.id)}
				{@const usage = placeUsage(g, p.id)}
				<Item.Root variant="outline" class="flex-col items-stretch gap-3 sm:flex-row sm:items-center {p.id === highlight ? 'border-primary' : ''}">
					<div class="flex min-w-0 flex-1 items-start gap-3">
						<Item.Media variant="icon" class="mt-0.5 shrink-0">{#if p.lat !== undefined}<MapPin />{:else}<MapPinOff class="opacity-50" />{/if}</Item.Media>
						<Item.Content class="min-w-0 flex-1">
							<Item.Title class="flex-wrap">
								<span>{p.name}</span>
								<Badge variant="secondary">{placeKindLabel(p.kind)}</Badge>
								{#if p.lat === undefined}<Badge variant="outline" class="text-muted-foreground">{m.no_pin_yet()}</Badge>{/if}
							</Item.Title>
							{#if p.address || placeLabel(p)}
								<Item.Description class="line-clamp-2">{p.address || placeLabel(p)}</Item.Description>
							{/if}
							{#if p.note}
								<p class="mt-1 text-xs text-muted-foreground">{p.note}</p>
							{/if}
							{#if usage.length}
								<p class="mt-0.5 text-xs text-muted-foreground">
									{#each usage.slice(0, 4) as u, i (u.person.id + i)}<a class="hover:underline" href={`/t/${current.id}/p/${u.person.id}`}>{fullName(u.person)}</a>{i < Math.min(usage.length, 4) - 1 ? ', ' : ''}{/each}{usage.length > 4 ? ` +${usage.length - 4}` : ''}
								</p>
							{/if}
							<PlacePhotos placeId={p.id} compact editable />
						</Item.Content>
					</div>
					<Item.Actions class="flex-wrap justify-end border-t pt-2.5 sm:border-0 sm:pt-0">
						{#if p.lat !== undefined && p.lng !== undefined}
							<Button size="sm" variant="ghost" href={directionsUrl(p.lat, p.lng)} target="_blank" rel="noopener">
								<Navigation />
								<span class="sm:sr-only">{m.directions()}</span>
							</Button>
						{/if}
						{#if current.canEdit}
							<PhotoUpload placeId={p.id} />
						{/if}
						<Button size="sm" variant="outline" onclick={() => edit(p)}>
							{p.lat === undefined && current.canEdit ? m.set_pin() : m.edit()}
						</Button>
						{#if current.canEdit && !usage.length}
							<Button size="sm" variant="ghost" onclick={() => (deleting = p)}>{m.delete()}</Button>
						{/if}
					</Item.Actions>
				</Item.Root>
			{/each}
		</Item.Group>
	{:else}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><MapPin /></Empty.Media>
				<Empty.Title>{query.trim() ? m.no_results() : m.no_places()}</Empty.Title>
				{#if !query.trim()}<Empty.Description>{m.no_pins_desc()}</Empty.Description>{/if}
			</Empty.Header>
			{#if !query.trim() && current.canEdit}
				<Empty.Content><Button onclick={() => edit()}><Plus />{m.new_place()}</Button></Empty.Content>
			{/if}
		</Empty.Root>
	{/if}
</div>

<PlaceForm bind:open={formOpen} place={editing} />

<AlertDialog.Root open={!!deleting} onOpenChange={(o) => !o && (deleting = null)}>
	<AlertDialog.Content>
		<AlertDialog.Header><AlertDialog.Title>{m.delete_place_q({ name: deleting?.name ?? '' })}</AlertDialog.Title></AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{m.cancel()}</AlertDialog.Cancel>
			<AlertDialog.Action onclick={del}>{m.delete()}</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
