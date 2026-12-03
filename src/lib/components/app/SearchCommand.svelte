<script lang="ts">
	import * as Command from '#lib/components/ui/command/index.js';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Network from '@lucide/svelte/icons/network';
	import Map from '@lucide/svelte/icons/map';
	import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
	import Link2 from '@lucide/svelte/icons/link-2';
	import { goto } from '$app/navigation';
	import { current } from '#lib/stores/tree.svelte.js';
	import { personContext, search } from '#lib/search/search.js';
	import { fmtDate, lifeSpan, placeKindLabel, placeLabel } from '#lib/format.js';
	import { fullName } from '#lib/model/names.js';
	import PersonAvatar from './PersonAvatar.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let { open = $bindable(false) }: { open?: boolean } = $props();
	let query = $state('');

	const hits = $derived(current.index && query.trim() ? search(current.index, query, { limit: 25 }) : []);
	const quickPeople = $derived.by(() => {
		const g = current.graph;
		const list = [...g.persons.values()];
		const homeId = current.tree?.homePersonId;
		if (homeId && g.persons.has(homeId)) {
			const idx = list.findIndex((p) => p.id === homeId);
			if (idx > 0) list.unshift(...list.splice(idx, 1));
		}
		return list.slice(0, 5);
	});

	function go(href: string) {
		open = false;
		query = '';
		void goto(href);
	}

	function onkeydown(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		const typing = t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
		if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
			e.preventDefault();
			open = !open;
		}
	}
</script>

<svelte:window {onkeydown} />

<Command.Dialog bind:open shouldFilter={false} title={m.search()} description={m.search_desc()}>
	<Command.Input bind:value={query} enterkeyhint="search" autocomplete="off" placeholder={m.search_everything()} />
	<Command.List>
		{#if query.trim()}
			<Command.Empty>{m.no_results()}</Command.Empty>
			{#each hits as h (h.id)}
				{#if h.type === 'person'}
					{@const p = current.graph.persons.get(h.id)}
					{#if p}
						<Command.Item value={h.id} onSelect={() => go(`/t/${current.id}/p/${h.id}`)}>
							<PersonAvatar person={p} class="size-8" />
							<div class="min-w-0 flex-1">
								<div class="truncate font-medium">{h.name} {#if lifeSpan(p)}<span class="font-normal text-muted-foreground">{lifeSpan(p)}</span>{/if}</div>
								{#if personContext(current.graph, h.id)}
									<div class="truncate text-xs text-muted-foreground">{personContext(current.graph, h.id)}</div>
								{/if}
							</div>
						</Command.Item>
					{/if}
				{:else if h.type === 'place'}
					{@const pl = current.graph.places.get(h.id)}
					<Command.Item value={h.id} onSelect={() => go(`/t/${current.id}/places?id=${h.id}`)}>
						<MapPin class="shrink-0 text-muted-foreground" />
						<div class="min-w-0 flex-1">
							<div class="truncate font-medium">{pl?.name ?? h.name}</div>
							{#if pl}
								<div class="truncate text-xs text-muted-foreground">{placeKindLabel(pl.kind)} · {placeLabel(pl)}</div>
							{/if}
						</div>
					</Command.Item>
				{:else}
					{@const ev = current.graph.events.get(h.id)}
					<Command.Item value={h.id} onSelect={() => go(ev?.personIds[0] ? `/t/${current.id}/p/${ev.personIds[0]}` : `/t/${current.id}/timeline`)}>
						<CalendarDays class="shrink-0 text-muted-foreground" />
						<div class="min-w-0 flex-1">
							<div class="truncate font-medium">{h.name}</div>
							{#if ev?.date}
								<div class="truncate text-xs text-muted-foreground">{fmtDate(ev.date)}</div>
							{/if}
						</div>
					</Command.Item>
				{/if}
			{/each}
		{:else}
			{#if quickPeople.length}
				<Command.Group heading={m.nav_people()}>
					{#each quickPeople as p (p.id)}
						<Command.Item value={`q:${p.id}`} onSelect={() => go(`/t/${current.id}/p/${p.id}`)}>
							<PersonAvatar person={p} class="size-7" />
							<div class="min-w-0 flex-1">
								<div class="truncate">{fullName(p)} {#if lifeSpan(p)}<span class="text-muted-foreground">{lifeSpan(p)}</span>{/if}</div>
								{#if personContext(current.graph, p.id)}
									<div class="truncate text-xs text-muted-foreground">{personContext(current.graph, p.id)}</div>
								{/if}
							</div>
						</Command.Item>
					{/each}
				</Command.Group>
			{/if}
			<Command.Group heading={m.group_explore()}>
				<Command.Item value="nav:tree" onSelect={() => go(`/t/${current.id}/tree`)}>
					<Network /><span>{m.nav_tree()}</span>
				</Command.Item>
				<Command.Item value="nav:map" onSelect={() => go(`/t/${current.id}/map`)}>
					<Map /><span>{m.nav_map()}</span>
				</Command.Item>
				<Command.Item value="nav:dates" onSelect={() => go(`/t/${current.id}/dates`)}>
					<CalendarHeart /><span>{m.nav_dates()}</span>
				</Command.Item>
				<Command.Item value="nav:kinship" onSelect={() => go(`/t/${current.id}/kinship`)}>
					<Link2 /><span>{m.nav_kinship()}</span>
				</Command.Item>
			</Command.Group>
			<p class="px-3 py-2 text-xs text-muted-foreground">{m.search_empty_hint()}</p>
		{/if}
	</Command.List>
</Command.Dialog>
