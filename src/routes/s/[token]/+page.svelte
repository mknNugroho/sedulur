<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import Lock from '@lucide/svelte/icons/lock';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import TreeChart from '#lib/components/app/TreeChart.svelte';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import { buildGraph, childrenOf, emptyTreeData, parentsOf, spousesOf, type Graph } from '#lib/model/graph.js';
	import { fullName } from '#lib/model/names.js';
	import { fmtDate, lifeSpan, placeName, sexLabel } from '#lib/format.js';
	import type { Family, LifeEvent, Person, Place } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	type PublicPayload = {
		requiresCode: boolean;
		hideLiving?: boolean;
		treeName?: string;
		expiresAt?: number;
		tree?: { id: string; name: string; homePersonId?: string };
		persons?: Person[];
		families?: Family[];
		places?: Place[];
		events?: LifeEvent[];
	};

	const token = $derived(page.params.token);

	let status = $state<'loading' | 'code' | 'ready' | 'error'>('loading');
	let hideLiving = $state(true);
	let treeName = $state('Sedulur');
	let homeId = $state<string | undefined>(undefined);
	let graph = $state<Graph>(buildGraph(emptyTreeData()));
	let focus = $state<string | undefined>(undefined);
	let picked = $state<string | undefined>(undefined);
	let orientation = $state<'vertical' | 'horizontal'>('vertical');
	let accessCode = $state('');
	let unlocking = $state(false);

	function applyPayload(data: PublicPayload) {
		if (data.requiresCode) {
			treeName = data.treeName ?? 'Sedulur';
			status = 'code';
			return;
		}
		const td = emptyTreeData();
		for (const p of data.persons ?? []) td.persons.set(p.id, p);
		for (const f of data.families ?? []) td.families.set(f.id, f);
		for (const pl of data.places ?? []) td.places.set(pl.id, pl);
		for (const ev of data.events ?? []) td.events.set(ev.id, ev);
		graph = buildGraph(td);
		hideLiving = data.hideLiving ?? true;
		treeName = data.tree?.name ?? 'Sedulur';
		homeId = data.tree?.homePersonId;
		focus = homeId && td.persons.has(homeId) ? homeId : td.persons.keys().next().value;
		status = 'ready';
	}

	async function loadInitial() {
		status = 'loading';
		try {
			const res = await fetch(`/api/share/${token}`);
			if (!res.ok) {
				status = 'error';
				return;
			}
			applyPayload((await res.json()) as PublicPayload);
		} catch {
			status = 'error';
		}
	}

	$effect(() => {
		if (token) void loadInitial();
	});

	$effect(() => {
		if (picked) {
			focus = picked;
			picked = undefined;
		}
	});

	async function unlock(e: SubmitEvent) {
		e.preventDefault();
		if (!accessCode.trim() || unlocking) return;
		unlocking = true;
		try {
			const res = await fetch(`/api/share/${token}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ code: accessCode.trim() })
			});
			if (res.status === 403) {
				toast.error(m.invalid_access_code());
				return;
			}
			if (!res.ok) {
				status = 'error';
				return;
			}
			applyPayload((await res.json()) as PublicPayload);
		} catch {
			toast.error(m.load_failed());
		} finally {
			unlocking = false;
		}
	}

	const selected = $derived(focus ? graph.persons.get(focus) : undefined);
</script>

<header class="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
	<div class="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
		<a href="/" class="inline-flex items-center gap-2 font-semibold">
			<TreeDeciduous class="size-5" />
			<span class="truncate">{treeName}</span>
		</a>
		<Badge variant="secondary">{m.public_share_badge()}</Badge>
	</div>
</header>

<main class="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
	{#if status === 'loading'}
		<div class="grid place-items-center py-24"><Spinner class="size-6" /></div>
	{:else if status === 'error'}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><TreeDeciduous /></Empty.Media>
				<Empty.Title>{m.public_share_expired()}</Empty.Title>
			</Empty.Header>
			<Empty.Content>
				<Button href="/">{m.nav_home()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else if status === 'code'}
		<Card.Root class="mx-auto max-w-md">
			<Card.Header>
				<Card.Title class="flex items-center gap-2"><Lock class="size-4" />{m.enter_access_code()}</Card.Title>
				<Card.Description>{m.enter_access_code_desc()}</Card.Description>
			</Card.Header>
			<Card.Content>
				<form onsubmit={unlock} class="space-y-4">
					<Field.Field>
						<Field.Label for="share-access-code">{m.otp_code()}</Field.Label>
						<Input id="share-access-code" bind:value={accessCode} placeholder={m.access_code_ph()} required />
					</Field.Field>
					<Button type="submit" class="w-full" disabled={unlocking || !accessCode.trim()}>
						{#if unlocking}<Spinner />{/if}{m.open()}
					</Button>
				</form>
			</Card.Content>
		</Card.Root>
	{:else if !graph.persons.size}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><TreeDeciduous /></Empty.Media>
				<Empty.Title>{m.tree_empty()}</Empty.Title>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="w-full sm:max-w-xs">
				<PersonPicker {graph} bind:value={picked} placeholder={m.search_name()} />
			</div>
			<Button
				variant="outline"
				size="sm"
				onclick={() => (orientation = orientation === 'vertical' ? 'horizontal' : 'vertical')}
			>
				{#if orientation === 'vertical'}
					<ArrowLeftRight />{m.tree_layout_horizontal()}
				{:else}
					<ArrowUpDown />{m.tree_layout_vertical()}
				{/if}
			</Button>
		</div>

		{#if focus}
			<div class="h-[62vh] min-h-[380px] overflow-hidden rounded-xl border bg-background">
				<TreeChart
					{graph}
					mainId={focus}
					{homeId}
					{orientation}
					onselect={(id) => (focus = id)}
				/>
			</div>
		{/if}

		{#if selected}
			<Card.Root>
				<Card.Header class="pb-3">
					<Card.Title class="flex flex-wrap items-center gap-2 text-lg">
						{fullName(selected)}
						{#if !selected.living}<Badge variant="secondary">{m.deceased_short()}</Badge>{/if}
					</Card.Title>
					<Card.Description>
						{[sexLabel(selected.sex), lifeSpan(selected)].filter(Boolean).join(' · ')}
					</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-2 text-sm">
					{#if selected.birth?.date || selected.birth?.placeId}
						<p>
							<span class="text-muted-foreground">{m.birth()}:</span>
							{[fmtDate(selected.birth?.date), placeName(graph, selected.birth?.placeId)].filter(Boolean).join(' · ')}
						</p>
					{/if}
					{#if !selected.living && (selected.death?.date || selected.death?.placeId)}
						<p>
							<span class="text-muted-foreground">{m.death()}:</span>
							{[fmtDate(selected.death?.date), placeName(graph, selected.death?.placeId)].filter(Boolean).join(' · ')}
						</p>
					{/if}
					{@const ps = parentsOf(graph, selected.id)}
					{@const sp = spousesOf(graph, selected.id)}
					{@const ch = childrenOf(graph, selected.id)}
					{#if ps.length}
						<p>
							<span class="text-muted-foreground">{m.parents()}:</span>
							{ps.map((x) => fullName(x)).join(', ')}
						</p>
					{/if}
					{#if sp.length}
						<p>
							<span class="text-muted-foreground">{m.spouse()}:</span>
							{sp.map((x) => fullName(x)).join(', ')}
						</p>
					{/if}
					{#if ch.length}
						<p>
							<span class="text-muted-foreground">{m.children()}:</span>
							{ch.map((x) => fullName(x)).join(', ')}
						</p>
					{/if}
					{#if selected.bio}
						<p class="pt-1 text-muted-foreground">{selected.bio}</p>
					{/if}
					{#if hideLiving && selected.living}
						<p class="pt-1 text-xs text-muted-foreground">{m.living_privacy_note()}</p>
					{/if}
				</Card.Content>
			</Card.Root>
		{/if}
	{/if}
</main>
