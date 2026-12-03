<script lang="ts">
	import * as Item from '#lib/components/ui/item/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import Search from '@lucide/svelte/icons/search';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Users from '@lucide/svelte/icons/users';
	import X from '@lucide/svelte/icons/x';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PersonForm from '#lib/components/app/PersonForm.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { personContext, search } from '#lib/search/search.js';
	import { fullName } from '#lib/model/names.js';
	import { sortKey } from '#lib/model/fuzzy-date.js';
	import { childrenOf, descendantIds, parentsOf, spousesOf } from '#lib/model/graph.js';
	import { deceasedLabel, lifeSpan } from '#lib/format.js';
	import { newId, upsert } from '#lib/db/plan.js';
	import type { Person } from '#lib/model/types.js';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let query = $state(page.url.searchParams.get('q') ?? '');
	let status = $state(page.url.searchParams.get('status') ?? 'all');
	let sex = $state('all');
	let region = $state('all');
	let domicile = $state(page.url.searchParams.get('domicile') ?? 'all');
	let sort = $state<'name' | 'birth'>('name');
	let branchOf = $state<string | undefined>();
	let limit = $state(100);
	let formOpen = $state(false);
	let filtersOpen = $state(false);

	const activeFilters = $derived(
		(status !== 'all' ? 1 : 0) + (sex !== 'all' ? 1 : 0) + (region !== 'all' ? 1 : 0) + (domicile !== 'all' ? 1 : 0) + (branchOf ? 1 : 0)
	);
	function resetFilters() {
		query = '';
		status = 'all';
		sex = 'all';
		region = 'all';
		domicile = 'all';
		branchOf = undefined;
	}

	const g = $derived(current.graph);
	const regions = $derived.by(() => {
		const s = new Set<string>();
		for (const p of g.places.values()) if (p.adminArea?.regency) s.add(p.adminArea.regency);
		return [...s].sort();
	});
	const domiciles = $derived.by(() => {
		const s = new Set<string>();
		for (const p of g.persons.values()) {
			const d = p.domicile?.trim();
			if (d) s.add(d);
		}
		return [...s].sort();
	});
	const branch = $derived(branchOf ? new Set([branchOf, ...descendantIds(g, branchOf)]) : null);
	const isUnlinked = (id: string) => !parentsOf(g, id).length && !spousesOf(g, id).length && !childrenOf(g, id).length;
	const unlinkedCount = $derived([...g.persons.keys()].filter(isUnlinked).length);

	const list = $derived.by(() => {
		let people: Person[];
		if (query.trim() && current.index)
			people = search(current.index, query, { type: 'person', limit: 500 })
				.map((h) => g.persons.get(h.id)!)
				.filter(Boolean);
		else {
			people = [...g.persons.values()];
			people.sort(
				sort === 'name'
					? (a, b) => fullName(a).localeCompare(fullName(b))
					: (a, b) => sortKey(a.birth?.date) - sortKey(b.birth?.date)
			);
		}
		return people.filter((p) => {
			if (status === 'living' && !p.living) return false;
			if (status === 'deceased' && p.living) return false;
			if (status === 'unlinked' && !isUnlinked(p.id)) return false;
			if (sex !== 'all' && p.sex !== sex) return false;
			if (branch && !branch.has(p.id)) return false;
			if (region !== 'all') {
				const ids = [p.birth?.placeId, p.death?.placeId, p.death?.burialPlaceId];
				if (!ids.some((id) => id && g.places.get(id)?.adminArea?.regency === region)) return false;
			}
			if (domicile !== 'all' && p.domicile?.trim() !== domicile) return false;
			return true;
		});
	});

	async function add(p: Person) {
		const person = { ...p, id: newId() };
		await mutate([upsert('person', undefined, person)], {
			message: m.person_added({ name: fullName(person) })
		});
		await goto(`/t/${current.id}/p/${person.id}`);
	}
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">{m.nav_people()}</h1>
			<div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
				<span>{m.n_results({ n: list.length })}</span>
				{#if unlinkedCount > 0 && status !== 'unlinked'}
					<span>·</span>
					<button
						type="button"
						class="text-primary hover:underline"
						onclick={() => {
							status = 'unlinked';
							filtersOpen = true;
						}}
					>
						{m.unlinked_count({ n: unlinkedCount })}
					</button>
				{/if}
			</div>
		</div>
		<Button onclick={() => (formOpen = true)}><UserPlus />{m.add_person()}</Button>
	</div>

	<InputGroup.Root>
		<InputGroup.Addon><Search /></InputGroup.Addon>
		<InputGroup.Input
			bind:value={query}
			placeholder={m.search_people_ph()}
			type="search"
			enterkeyhint="search"
			autocomplete="off"
		/>
		{#if query}
			<InputGroup.Addon align="inline-end">
				<Button size="icon-xs" variant="ghost" aria-label={m.clear()} onclick={() => (query = '')}><X /></Button>
			</InputGroup.Addon>
		{/if}
	</InputGroup.Root>

	<div class="space-y-2.5">
		<div class="flex flex-wrap items-center gap-2 sm:hidden">
			<Button
				variant={activeFilters ? 'secondary' : 'outline'}
				size="sm"
				aria-expanded={filtersOpen}
				onclick={() => (filtersOpen = !filtersOpen)}
			>
				<SlidersHorizontal />
				{m.filter()}{#if activeFilters} <Badge variant="default" class="ml-0.5 h-5 px-1.5 text-[11px]">{activeFilters}</Badge>{/if}
			</Button>
			{#if !query.trim()}
				<Select.Root type="single" bind:value={sort}>
					<Select.Trigger size="sm">
						{sort === 'name' ? m.sort_name() : m.sort_birth()}
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="name">{m.sort_name()}</Select.Item>
						<Select.Item value="birth">{m.sort_birth()}</Select.Item>
					</Select.Content>
				</Select.Root>
			{/if}
			{#if activeFilters || query.trim()}
				<Button variant="ghost" size="sm" class="ml-auto" onclick={resetFilters}>{m.reset_filters()}</Button>
			{/if}
		</div>

		<div class="{filtersOpen ? 'grid' : 'hidden'} grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center">
			<Select.Root type="single" bind:value={status}>
				<Select.Trigger size="sm" class="w-full sm:w-auto">
					{status === 'living' ? m.living() : status === 'deceased' ? m.deceased() : status === 'unlinked' ? m.filter_unlinked() : m.all_status()}
				</Select.Trigger>
				<Select.Content>
					<Select.Item value="all">{m.all_status()}</Select.Item>
					<Select.Item value="living">{m.living()}</Select.Item>
					<Select.Item value="deceased">{m.deceased()}</Select.Item>
					<Select.Item value="unlinked">{m.filter_unlinked()}</Select.Item>
				</Select.Content>
			</Select.Root>
			<Select.Root type="single" bind:value={sex}>
				<Select.Trigger size="sm" class="w-full sm:w-auto">
					{sex === 'M' ? m.sex_male() : sex === 'F' ? m.sex_female() : m.all_sex()}
				</Select.Trigger>
				<Select.Content>
					<Select.Item value="all">{m.all_sex()}</Select.Item>
					<Select.Item value="M">{m.sex_male()}</Select.Item>
					<Select.Item value="F">{m.sex_female()}</Select.Item>
				</Select.Content>
			</Select.Root>
			{#if regions.length}
				<Select.Root type="single" bind:value={region}>
					<Select.Trigger size="sm" class="w-full sm:w-auto">{region === 'all' ? m.all_regions() : region}</Select.Trigger>
					<Select.Content>
						<Select.Item value="all">{m.all_regions()}</Select.Item>
						{#each regions as r (r)}<Select.Item value={r}>{r}</Select.Item>{/each}
					</Select.Content>
				</Select.Root>
			{/if}
			{#if domiciles.length}
				<Select.Root type="single" bind:value={domicile}>
					<Select.Trigger size="sm" class="w-full sm:w-auto">{domicile === 'all' ? m.all_domiciles() : domicile}</Select.Trigger>
					<Select.Content>
						<Select.Item value="all">{m.all_domiciles()}</Select.Item>
						{#each domiciles as d (d)}<Select.Item value={d}>{d}</Select.Item>{/each}
					</Select.Content>
				</Select.Root>
			{/if}
			{#if !query.trim()}
				<Select.Root type="single" bind:value={sort}>
					<Select.Trigger size="sm" class="hidden sm:inline-flex">
						{sort === 'name' ? m.sort_name() : m.sort_birth()}
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="name">{m.sort_name()}</Select.Item>
						<Select.Item value="birth">{m.sort_birth()}</Select.Item>
					</Select.Content>
				</Select.Root>
			{/if}
			<div class="min-w-0 min-[360px]:col-span-2 sm:min-w-48 sm:flex-1 sm:max-w-64">
				<PersonPicker bind:value={branchOf} placeholder={m.filter_branch()} />
			</div>
			{#if activeFilters || query.trim()}
				<Button variant="ghost" size="sm" class="hidden sm:inline-flex" onclick={resetFilters}>
					{m.reset_filters()}
				</Button>
			{/if}
		</div>
	</div>

	{#if list.length}
		<Item.Group class="gap-1">
			{#each list.slice(0, limit) as p (p.id)}
				<Item.Root size="sm">
					{#snippet child({ props })}
						<a href={`/t/${current.id}/p/${p.id}`} {...props}>
							<Item.Media><PersonAvatar person={p} /></Item.Media>
							<Item.Content class="min-w-0">
								<Item.Title class="truncate">
									{fullName(p)}
									{#if p.nickname?.length}<span class="font-normal text-muted-foreground">
											“{p.nickname[0]}”
										</span>{/if}
								</Item.Title>
								<Item.Description class="truncate">
									{[lifeSpan(p), personContext(g, p.id)].filter(Boolean).join(' · ')}
								</Item.Description>
							</Item.Content>
							{#if !p.living}<Item.Actions>
									<Badge variant="outline">{deceasedLabel(p.sex)}</Badge>
								</Item.Actions>{/if}
						</a>
					{/snippet}
				</Item.Root>
			{/each}
		</Item.Group>
		{#if list.length > limit}
			<Button variant="outline" class="w-full" onclick={() => (limit += 100)}>{m.load_more()}</Button>
		{/if}
	{:else}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><Users /></Empty.Media>
				<Empty.Title>{g.persons.size ? m.no_matching_people() : m.tree_empty()}</Empty.Title>
			</Empty.Header>
			<Empty.Content>
				{#if g.persons.size}
					<Button variant="outline" onclick={resetFilters}>{m.reset_filters()}</Button>
				{:else if current.canEdit}
					<Button onclick={() => (formOpen = true)}><UserPlus />{m.add_person()}</Button>
				{/if}
			</Empty.Content>
		</Empty.Root>
	{/if}
</div>

<PersonForm bind:open={formOpen} onsubmit={add} />
