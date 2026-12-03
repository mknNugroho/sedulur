<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import House from '@lucide/svelte/icons/house';
	import Printer from '@lucide/svelte/icons/printer';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AddRelativeDialog from '#lib/components/app/AddRelativeDialog.svelte';
	import TreeChart from '#lib/components/app/TreeChart.svelte';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import type { RelativeKind } from '#lib/db/plan.js';
	import { childrenOf, parentsOf, spousesOf } from '#lib/model/graph.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { kinshipTerm } from '#lib/kinship/kinship.js';
	import { fullName } from '#lib/model/names.js';
	import { lifeSpan } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	const g = $derived(current.graph);
	const homeId = $derived(current.tree?.homePersonId);
	const homePerson = $derived(homeId ? g.persons.get(homeId) : undefined);
	const fallback = $derived(homeId && g.persons.has(homeId) ? homeId : g.persons.keys().next().value);
	let focus = $state<string | undefined>(page.url.searchParams.get('focus') ?? undefined);
	const mainId = $derived(focus && g.persons.has(focus) ? focus : fallback);
	let depth = $state('3');
	let orientation = $state<'vertical' | 'horizontal'>('vertical');
	let picked = $state<string | undefined>();
	let addOpen = $state(false);
	let addKind = $state<RelativeKind>('spouse');
	let chartRef = $state<{ fitSync: (forPrint?: boolean) => void } | null>(null);

	function handlePrint() {
		chartRef?.fitSync(true);
		requestAnimationFrame(() => print());
	}

	$effect(() => {
		if (picked) {
			focus = picked;
			picked = undefined;
		}
	});

	const selected = $derived(mainId ? g.persons.get(mainId) : undefined);
	const selectedRel = $derived(
		selected && homeId && selected.id !== homeId && g.persons.has(homeId)
			? kinshipTerm(g, homeId, selected.id, settings.vocab)
			: ''
	);
	const selectedCounts = $derived(
		selected
			? m.tree_rel_summary({
					parents: parentsOf(g, selected.id).length,
					spouses: spousesOf(g, selected.id).length,
					children: childrenOf(g, selected.id).length
				})
			: ''
	);

	function openAdd(kind: RelativeKind) {
		addKind = kind;
		addOpen = true;
	}
</script>

<svelte:head>
	{@html '<style>@media print{@page{size:landscape;margin:10mm}}</style>'}
</svelte:head>

<div class="flex h-[calc(100dvh-var(--header-h)-var(--bottom-nav-h))] flex-col print:block print:h-auto print:w-full print:bg-white print:text-black">
	{#if !mainId}
		<Empty.Root class="m-4 w-auto border sm:m-6">
			<Empty.Header><Empty.Title>{m.tree_empty()}</Empty.Title></Empty.Header>
			<Empty.Content><Button href={`/t/${current.id}/people`}>{m.add_person()}</Button></Empty.Content>
		</Empty.Root>
	{:else}
		<div class="hidden items-baseline justify-between gap-4 border-b border-zinc-300 px-1 pb-2 print:mb-2 print:flex">
			<div>
				<h1 class="text-lg font-semibold text-zinc-950">{current.tree?.name ?? 'Sedulur'}</h1>
				{#if selected}
					<p class="text-xs text-zinc-600">
						{m.tree_legend_focus()}: {fullName(selected)} · {m.generations_n({ n: depth })}
					</p>
				{/if}
			</div>
			<div class="flex items-center gap-3 text-[11px] text-zinc-600">
				<span class="inline-flex items-center gap-1"><span class="size-2 rounded-full bg-sky-500"></span>{m.tree_legend_male()}</span>
				<span class="inline-flex items-center gap-1"><span class="size-2 rounded-full bg-rose-500"></span>{m.tree_legend_female()}</span>
			</div>
		</div>
		<div class="flex flex-wrap items-center gap-2 border-b p-2 print:hidden">
			<div class="min-w-0 flex-1 sm:w-64 sm:flex-none"><PersonPicker bind:value={picked} placeholder={m.focus_on()} /></div>
			<Select.Root type="single" bind:value={depth}>
				<Select.Trigger size="sm">{m.generations_n({ n: depth })}</Select.Trigger>
				<Select.Content>
					{#each ['2', '3', '4', '6', '10'] as d (d)}<Select.Item value={d}>{m.generations_n({ n: d })}</Select.Item>{/each}
				</Select.Content>
			</Select.Root>
			<Button
				variant="outline"
				size="sm"
				aria-label={orientation === 'vertical' ? m.tree_layout_vertical() : m.tree_layout_horizontal()}
				title={orientation === 'vertical' ? m.tree_layout_vertical() : m.tree_layout_horizontal()}
				onclick={() => (orientation = orientation === 'vertical' ? 'horizontal' : 'vertical')}
			>
				{#if orientation === 'vertical'}<ArrowUpDown />{:else}<ArrowLeftRight />{/if}
				<span class="hidden md:inline">{orientation === 'vertical' ? m.tree_layout_vertical() : m.tree_layout_horizontal()}</span>
			</Button>
			{#if homePerson && mainId !== homePerson.id}
				<Button variant="outline" size="sm" title={m.tree_back_home({ name: fullName(homePerson) })} aria-label={m.tree_back_home({ name: fullName(homePerson) })} onclick={() => (focus = homePerson.id)}>
					<House />
					<span class="hidden lg:inline">{m.tree_back_home({ name: fullName(homePerson) })}</span>
				</Button>
			{/if}
			<Button variant="ghost" size="sm" class="hidden sm:inline-flex" onclick={handlePrint}><Printer />{m.print()}</Button>
			{#if selected}
				<div class="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
					<PersonAvatar person={selected} class="size-8" />
					<div class="min-w-0 flex-1 text-sm leading-tight">
						<div class="truncate font-medium">
							{fullName(selected)}{#if selected.nickname?.[0]} <span class="font-normal text-muted-foreground">“{selected.nickname[0]}”</span>{/if}
						</div>
						<div class="truncate text-xs text-muted-foreground">{[lifeSpan(selected), selectedRel || selectedCounts].filter(Boolean).join(' · ')}</div>
					</div>
					{#if current.canEdit}
						<DropdownMenu.Root>
							<DropdownMenu.Trigger>
								{#snippet child({ props })}
									<Button {...props} size="sm" variant="outline" aria-label={m.tree_add_relative()} title={m.tree_add_relative()}>
										<UserPlus />
										<span class="hidden sm:inline">{m.tree_add_relative()}</span>
									</Button>
								{/snippet}
							</DropdownMenu.Trigger>
							<DropdownMenu.Content align="end">
								<DropdownMenu.Item onclick={() => openAdd('spouse')}>{m.add_spouse()}</DropdownMenu.Item>
								<DropdownMenu.Item onclick={() => openAdd('child')}>{m.add_child()}</DropdownMenu.Item>
								<DropdownMenu.Item onclick={() => openAdd('parent')}>{m.add_parent()}</DropdownMenu.Item>
								<DropdownMenu.Item onclick={() => openAdd('sibling')}>{m.add_sibling()}</DropdownMenu.Item>
							</DropdownMenu.Content>
						</DropdownMenu.Root>
					{/if}
					<Button size="sm" href={`/t/${current.id}/p/${selected.id}`}><ExternalLink />{m.open_profile()}</Button>
				</div>
			{/if}
		</div>
		<div class="min-h-0 flex-1 print:h-[610px] print:w-full print:overflow-hidden">
			<TreeChart
				bind:this={chartRef}
				treeId={current.id}
				{homeId}
				graph={g}
				{mainId}
				{orientation}
				ancestry={+depth}
				progeny={+depth}
				onselect={(id) => {
					if (id === mainId) void goto(`/t/${current.id}/p/${id}`);
					else focus = id;
				}}
			/>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground print:hidden">
			<p class="min-w-0">{m.tree_hint()}</p>
			<div class="hidden items-center gap-3 sm:flex">
				<span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-[oklch(0.68_0.12_235)]"></span>{m.tree_legend_male()}</span>
				<span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-[oklch(0.7_0.13_10)]"></span>{m.tree_legend_female()}</span>
				<span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-xs ring-2 ring-primary"></span>{m.tree_legend_focus()}</span>
			</div>
		</div>
		{#if selected && current.canEdit}
			<AddRelativeDialog bind:open={addOpen} personId={selected.id} kind={addKind} />
		{/if}
	{/if}
</div>
