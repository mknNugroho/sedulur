<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import House from '@lucide/svelte/icons/house';
	import Printer from '@lucide/svelte/icons/printer';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import GitFork from '@lucide/svelte/icons/git-fork';
	import Download from '@lucide/svelte/icons/download';
	import CopyPlus from '@lucide/svelte/icons/copy-plus';
	import Link2 from '@lucide/svelte/icons/link-2';
	import X from '@lucide/svelte/icons/x';
	import { ulid } from 'ulid';
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AddRelativeDialog from '#lib/components/app/AddRelativeDialog.svelte';
	import TreeChart from '#lib/components/app/TreeChart.svelte';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import { upsert, type RelativeKind } from '#lib/db/plan.js';
	import { commit, type Change } from '#lib/db/ops.js';
	import { db } from '#lib/db/db.js';
	import { createRemoteTree } from '#lib/sync/engine.js';
	import { exportGedcom } from '#lib/gedcom/gedcom.js';
	import { childrenOf, extractBranch, parentsOf, spousesOf } from '#lib/model/graph.js';
	import type { Tree } from '#lib/model/types.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { settings, type CardSubtitleMode } from '#lib/stores/settings.svelte.js';
	import { kinshipTerm, relate } from '#lib/kinship/kinship.js';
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
	let branchOnly = $state(false);
	let copyOpen = $state(false);
	let copyName = $state('');
	let copying = $state(false);
	let kinOpen = $state(false);
	let kinA = $state<string | undefined>(current.tree?.homePersonId);
	let kinB = $state<string | undefined>();
	let chartRef = $state<{ fitSync: (forPrint?: boolean) => void } | null>(null);

	const branchGraph = $derived(mainId ? extractBranch(g, mainId) : g);
	const activeGraph = $derived(branchOnly ? branchGraph : g);
	const kinRel = $derived(kinOpen && kinA && kinB ? relate(activeGraph, kinA, kinB) : null);
	const kinPath = $derived(kinRel && 'path' in kinRel ? kinRel.path : []);
	const highlightIds = $derived(
		kinOpen && kinA && kinB && kinRel && kinRel.type !== 'none'
			? [kinA, ...kinPath.map((s) => s.to)]
			: []
	);
	const stepLabel = { parent: m.step_parent(), child: m.step_child(), spouse: m.step_spouse() };

	function handlePrint() {
		chartRef?.fitSync(true);
		requestAnimationFrame(() => print());
	}

	function downloadFile(content: string, filename: string, type: string) {
		const a = Object.assign(document.createElement('a'), {
			href: URL.createObjectURL(new Blob([content], { type })),
			download: filename
		});
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}

	function exportBranchGedcom() {
		if (!mainId || !selected) return;
		const slug = fullName(selected).toLowerCase().replace(/[^a-z0-9]+/g, '-');
		downloadFile(exportGedcom(branchGraph), `${slug}-cabang.ged`, 'text/plain');
	}

	function exportBranchJson() {
		if (!mainId || !selected) return;
		const slug = fullName(selected).toLowerCase().replace(/[^a-z0-9]+/g, '-');
		const data = {
			tree: current.tree?.name,
			focus: fullName(selected),
			persons: [...branchGraph.persons.values()],
			families: [...branchGraph.families.values()],
			places: [...branchGraph.places.values()]
		};
		downloadFile(JSON.stringify(data, null, 2), `${slug}-cabang.json`, 'application/json');
	}

	function openCopyBranch() {
		if (!selected) return;
		copyName = m.branch_default_name({ name: fullName(selected) });
		copyOpen = true;
	}

	async function createFromBranch(e: SubmitEvent) {
		e.preventDefault();
		if (!mainId || !copyName.trim() || copying) return;
		copying = true;
		const tree: Tree = {
			id: ulid(),
			name: copyName.trim(),
			homePersonId: mainId,
			role: 'local',
			createdAt: Date.now(),
			lastOpenedAt: Date.now()
		};
		try {
			const created =
				auth.status === 'signed-in' && auth.isApproved
					? await createRemoteTree(tree, auth.user?.email)
					: (await db.trees.put(tree), tree);

			const changes: Change[] = [
				...[...branchGraph.places.values()].map((pl) => upsert('place', undefined, pl)),
				...[...branchGraph.persons.values()].map((p) => upsert('person', undefined, p)),
				...[...branchGraph.families.values()].map((f) => upsert('family', undefined, f))
			];
			await commit(created.id, changes);
			copyOpen = false;
			await goto(`/t/${created.id}`);
		} catch (err) {
			toast.error(m.create_tree_failed());
			console.error(err);
		} finally {
			copying = false;
		}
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
			<Select.Root type="single" value={settings.cardSubtitle} onValueChange={(v) => (settings.cardSubtitle = v as CardSubtitleMode)}>
				<Select.Trigger size="sm" class="hidden sm:inline-flex">
					{settings.cardSubtitle === 'domicile'
						? m.card_sub_domicile()
						: settings.cardSubtitle === 'birthplace'
							? m.card_sub_birthplace()
							: settings.cardSubtitle === 'none'
								? m.card_sub_none()
								: m.card_sub_auto()}
				</Select.Trigger>
				<Select.Content>
					<Select.Item value="auto">{m.card_sub_auto()}</Select.Item>
					<Select.Item value="domicile">{m.card_sub_domicile()}</Select.Item>
					<Select.Item value="birthplace">{m.card_sub_birthplace()}</Select.Item>
					<Select.Item value="none">{m.card_sub_none()}</Select.Item>
				</Select.Content>
			</Select.Root>
			<Button
				variant={branchOnly ? 'default' : 'outline'}
				size="sm"
				title={m.branch_only()}
				onclick={() => (branchOnly = !branchOnly)}
			>
				<GitFork />
				<span class="hidden md:inline">{m.branch_only()}</span>
			</Button>
			<Button
				variant={kinOpen ? 'default' : 'outline'}
				size="sm"
				title={m.nav_kinship()}
				onclick={() => {
					kinOpen = !kinOpen;
					if (kinOpen && !kinA) kinA = mainId;
				}}
			>
				<Link2 />
				<span class="hidden md:inline">{m.nav_kinship()}</span>
			</Button>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="sm">
							<Printer />
							<span class="hidden sm:inline">{m.print()}</span>
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start">
					<DropdownMenu.Item onclick={handlePrint}><Printer />{m.branch_print()}</DropdownMenu.Item>
					<DropdownMenu.Item onclick={exportBranchGedcom}><Download />{m.branch_export_ged()}</DropdownMenu.Item>
					<DropdownMenu.Item onclick={exportBranchJson}><Download />{m.branch_export_json()}</DropdownMenu.Item>
					{#if auth.status !== 'signed-in' || auth.isApproved}
						<DropdownMenu.Separator />
						<DropdownMenu.Item onclick={openCopyBranch}><CopyPlus />{m.branch_copy_title()}</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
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
		{#if kinOpen}
			<div class="flex flex-col gap-2 border-b bg-muted/30 px-3 py-2 text-sm print:hidden">
				<div class="flex flex-wrap items-center gap-2">
					<div class="min-w-44 flex-1 sm:max-w-56">
						<PersonPicker graph={activeGraph} bind:value={kinA} placeholder={m.person_a()} />
					</div>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={m.swap()}
						onclick={() => ([kinA, kinB] = [kinB, kinA])}
					>
						<ArrowLeftRight class="size-4" />
					</Button>
					<div class="min-w-44 flex-1 sm:max-w-56">
						<PersonPicker graph={activeGraph} bind:value={kinB} placeholder={m.person_b()} />
					</div>
					{#if kinA && kinB && kinRel}
						{@const pa = activeGraph.persons.get(kinA)}
						{@const pb = activeGraph.persons.get(kinB)}
						{#if pa && pb}
							<div class="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
								{#if kinRel.type === 'self'}
									<span class="text-muted-foreground">{m.kinship_same_person()}</span>
								{:else if kinRel.type === 'none'}
									<span class="text-muted-foreground">{m.no_results()}</span>
								{:else}
									<span class="font-medium">{fullName(pb)}</span>
									<span class="text-muted-foreground">{m.is_the()}</span>
									<span class="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-600 dark:text-amber-400">
										{kinshipTerm(activeGraph, kinA, kinB, settings.vocab, kinRel)}
									</span>
									<span class="text-muted-foreground">{m.of_person()}</span>
									<span class="font-medium">{fullName(pa)}</span>
								{/if}
							</div>
						{/if}
					{/if}
					<Button
						variant="ghost"
						size="icon-sm"
						class="ml-auto"
						aria-label={m.close()}
						onclick={() => (kinOpen = false)}
					>
						<X class="size-4" />
					</Button>
				</div>
				{#if kinPath.length && kinA}
					{@const startP = activeGraph.persons.get(kinA)}
					{#if startP}
						<div class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
							<span class="font-medium text-foreground">{fullName(startP)}</span>
							{#each kinPath as step, i (i)}
								{@const sp = activeGraph.persons.get(step.to)}
								<span>→</span>
								<span>{stepLabel[step.rel]}</span>
								<span>→</span>
								{#if sp}<span class="font-medium text-foreground">{fullName(sp)}</span>{/if}
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		{/if}
		<div class="min-h-0 flex-1 print:h-[610px] print:w-full print:overflow-hidden">
			{#key branchOnly}
				<TreeChart
					bind:this={chartRef}
					treeId={current.id}
					{homeId}
					graph={activeGraph}
					{mainId}
					{orientation}
					{highlightIds}
					subtitleMode={settings.cardSubtitle}
					ancestry={+depth}
					progeny={+depth}
					onselect={(id) => {
						if (id === mainId) void goto(`/t/${current.id}/p/${id}`);
						else focus = id;
					}}
				/>
			{/key}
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
		{#if selected}
			<Dialog.Root bind:open={copyOpen}>
				<Dialog.Content class="sm:max-w-md">
					<Dialog.Header>
						<Dialog.Title>{m.branch_copy_title()}</Dialog.Title>
						<Dialog.Description>{m.branch_copy_desc({ name: fullName(selected) })}</Dialog.Description>
					</Dialog.Header>
					<form onsubmit={createFromBranch} class="space-y-4">
						<Field.Field>
							<Field.Label for="branch-tree-name">{m.tree_name()}</Field.Label>
							<Input id="branch-tree-name" bind:value={copyName} required />
						</Field.Field>
						<Dialog.Footer>
							<Button type="submit" disabled={copying || !copyName.trim()}>
								{#if copying}<Spinner />{/if}{m.create()}
							</Button>
						</Dialog.Footer>
					</form>
				</Dialog.Content>
			</Dialog.Root>
		{/if}
	{/if}
</div>
