<script lang="ts">
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import { current } from '#lib/stores/tree.svelte.js';
	import { search, personContext } from '#lib/search/search.js';
	import { fullName } from '#lib/model/names.js';
	import { lifeSpan } from '#lib/format.js';
	import type { Graph } from '#lib/model/graph.js';
	import type { Person } from '#lib/model/types.js';
	import PersonAvatar from './PersonAvatar.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let {
		value = $bindable(),
		exclude = [],
		sexFilter,
		graph: customGraph,
		placeholder,
		onselect
	}: {
		value?: string;
		exclude?: string[];
		sexFilter?: Person['sex'][];
		graph?: Graph;
		placeholder?: string;
		onselect?: (id: string) => void;
	} = $props();

	let open = $state(false);
	let query = $state('');

	const activeGraph = $derived(customGraph ?? current.graph);

	const results = $derived.by(() => {
		const g = activeGraph;
		const ids = query.trim() && current.index && !customGraph ? search(current.index, query, { type: 'person', limit: 60 }).map((h) => h.id) : [...g.persons.keys()];
		return ids
			.filter((id) => !exclude.includes(id))
			.map((id) => g.persons.get(id))
			.filter((p): p is Person => {
				if (!p) return false;
				if (sexFilter && !sexFilter.includes(p.sex)) return false;
				if (query.trim() && (customGraph || !current.index)) {
					return fullName(p).toLowerCase().includes(query.trim().toLowerCase());
				}
				return true;
			})
			.slice(0, 30);
	});
	const selected = $derived(value ? activeGraph.persons.get(value) : undefined);
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="outline" class="w-full justify-between font-normal" role="combobox" aria-expanded={open}>
				<span class="truncate">{selected ? fullName(selected) : (placeholder ?? m.pick_person())}</span>
				<ChevronsUpDown class="opacity-50" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content class="w-(--bits-popover-anchor-width) min-w-60 max-w-[calc(100vw-1.5rem)] p-0 sm:min-w-72" align="start">
		<Command.Root shouldFilter={false}>
			<Command.Input bind:value={query} enterkeyhint="search" autocomplete="off" placeholder={m.search_name()} />
			<Command.List>
				<Command.Empty>{m.no_results()}</Command.Empty>
				{#each results as p (p.id)}
					<Command.Item
						value={p.id}
						onSelect={() => {
							value = p.id;
							open = false;
							onselect?.(p.id);
						}}
					>
						<PersonAvatar person={p} class="size-7" />
						<div class="min-w-0">
							<div class="truncate">{fullName(p)} <span class="text-muted-foreground">{lifeSpan(p)}</span></div>
							<div class="truncate text-xs text-muted-foreground">{personContext(activeGraph, p.id)}</div>
						</div>
					</Command.Item>
				{/each}
			</Command.List>
		</Command.Root>
	</Popover.Content>
</Popover.Root>
