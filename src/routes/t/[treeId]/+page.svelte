<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Network from '@lucide/svelte/icons/network';
	import Upload from '@lucide/svelte/icons/upload';
	import Users from '@lucide/svelte/icons/users';
	import HeartHandshake from '@lucide/svelte/icons/heart-handshake';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import ImageIcon from '@lucide/svelte/icons/image';
	import PieChart from '@lucide/svelte/icons/pie-chart';
	import BarChart3 from '@lucide/svelte/icons/bar-chart-3';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { goto } from '$app/navigation';
	import { liveQuery } from 'dexie';
	import PersonForm from '#lib/components/app/PersonForm.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import UpcomingList from '#lib/components/app/UpcomingList.svelte';
	import DonutChart from '#lib/components/app/DonutChart.svelte';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { upcomingDates } from '#lib/calendar/upcoming.js';
	import { kinshipTerm, relate } from '#lib/kinship/kinship.js';
	import { personContext } from '#lib/search/search.js';
	import { newId, upsert } from '#lib/db/plan.js';
	import { db } from '#lib/db/db.js';
	import { parentsOf } from '#lib/model/graph.js';
	import { fullName } from '#lib/model/names.js';
	import { lifeSpan } from '#lib/format.js';
	import type { Person } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	let formOpen = $state(false);
	let chartMode = $state<'donut' | 'bar'>('donut');
	const g = $derived(current.graph);

	const domiciles = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const p of g.persons.values()) {
			const d = p.domicile?.trim();
			if (!d) continue;
			counts.set(d, (counts.get(d) ?? 0) + 1);
		}
		const rows = [...counts.entries()]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
		const max = rows[0]?.count ?? 1;
		return { rows, max };
	});

	const sexSlices = $derived.by(() => {
		let male = 0;
		let female = 0;
		let unknown = 0;
		for (const p of g.persons.values()) {
			if (p.sex === 'M') male++;
			else if (p.sex === 'F') female++;
			else unknown++;
		}
		return [
			{ label: m.sex_male(), value: male, color: '#0284c7' },
			{ label: m.sex_female(), value: female, color: '#e11d48' },
			{ label: m.sex_unknown(), value: unknown, color: '#94a3b8' }
		];
	});

	const livingSlices = $derived.by(() => {
		let living = 0;
		let deceased = 0;
		for (const p of g.persons.values()) {
			if (p.living) living++;
			else deceased++;
		}
		return [
			{ label: m.living(), value: living, color: '#10b981' },
			{ label: m.deceased(), value: deceased, color: '#64748b' }
		];
	});

	const GEN_COLORS = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#e11d48', '#0284c7', '#65a30d', '#64748b'];

	const generationSlices = $derived.by(() => {
		const gen = new Map<string, number>();
		for (const p of g.persons.values()) gen.set(p.id, 1);

		const maxIter = Math.min(20, g.persons.size + 1);
		for (let i = 0; i < maxIter; i++) {
			let changed = false;
			for (const f of g.families.values()) {
				const partnerGens = f.partnerIds.filter((id) => g.persons.has(id)).map((id) => gen.get(id) ?? 1);
				if (partnerGens.length) {
					const maxP = Math.max(...partnerGens);
					for (const pid of f.partnerIds) {
						if (g.persons.has(pid) && parentsOf(g, pid).length === 0 && (gen.get(pid) ?? 1) < maxP) {
							gen.set(pid, maxP);
							changed = true;
						}
					}
					for (const c of f.children) {
						if (g.persons.has(c.personId) && (gen.get(c.personId) ?? 1) < maxP + 1) {
							gen.set(c.personId, maxP + 1);
							changed = true;
						}
					}
				}
			}
			if (!changed) break;
		}

		const counts = new Map<number, number>();
		for (const v of gen.values()) counts.set(v, (counts.get(v) ?? 0) + 1);
		return [...counts.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([n, value], idx) => ({
				label: m.generation_n({ n }),
				value,
				color: GEN_COLORS[idx % GEN_COLORS.length]
			}));
	});
	const stats = $derived({
		people: g.persons.size,
		living: [...g.persons.values()].filter((p) => p.living).length,
		places: [...g.places.values()].filter((p) => p.lat !== undefined).length,
		photos: g.media.size
	});
	const upcoming = $derived(upcomingDates(g, { days: 30, hijri: settings.showHijri, javanese: settings.showJavanese }).slice(0, 8));
	const home = $derived(current.tree?.homePersonId ? g.persons.get(current.tree.homePersonId) : undefined);

	let recentIds = $state<string[]>([]);
	$effect(() => {
		const id = current.id;
		if (!id) return;
		const sub = liveQuery(async () => {
			const rows = await db.history.where('treeId').equals(id).reverse().limit(60).toArray();
			return [...new Set(rows.filter((r) => r.kind === 'person').map((r) => r.entityId))].slice(0, 6);
		}).subscribe((ids) => (recentIds = ids));
		return () => sub.unsubscribe();
	});
	const recent = $derived(recentIds.map((id) => g.persons.get(id)).filter((p): p is Person => !!p));
	const featured = $derived.by(() => {
		if (recent.length) return recent;
		const all = [...g.persons.values()];
		if (home) {
			const idx = all.findIndex((x) => x.id === home.id);
			if (idx > 0) all.unshift(...all.splice(idx, 1));
		}
		return all.slice(0, 6);
	});
	const personSub = (p: Person) => {
		const r = home && home.id !== p.id ? relate(g, home.id, p.id) : null;
		const rel = r && r.type !== 'none' && r.type !== 'self' ? kinshipTerm(g, home!.id, p.id, settings.vocab, r) : '';
		const ctx = rel ? '' : personContext(g, p.id);
		return [rel, lifeSpan(p), ctx].filter(Boolean).join(' · ');
	};

	async function addFirst(p: Person) {
		const person = { ...p, id: newId() };
		await mutate([upsert('person', undefined, person)], { message: m.person_added({ name: fullName(person) }) });
		if (current.tree && !current.tree.homePersonId && current.canEdit) await db.trees.update(current.tree.id, { homePersonId: person.id });
		await goto(`/t/${current.id}/p/${person.id}`);
	}
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	{#if !g.persons.size}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><UserPlus /></Empty.Media>
				<Empty.Title>{m.start_title()}</Empty.Title>
				<Empty.Description>{m.start_desc()}</Empty.Description>
			</Empty.Header>
			<Empty.Content class="flex-row flex-wrap justify-center">
				<Button onclick={() => (formOpen = true)} disabled={current.isReader}><UserPlus />{m.add_first_person()}</Button>
				<Button variant="outline" href={`/t/${current.id}/settings#import`}><Upload />{m.import_data()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h1 class="text-2xl font-semibold tracking-tight">{current.tree?.name}</h1>
			<div class="flex gap-2">
				<Button variant="outline" href={`/t/${current.id}/tree${home ? `?focus=${home.id}` : ''}`}><Network />{m.view_tree()}</Button>
				<Button onclick={() => (formOpen = true)}><UserPlus />{m.add_person()}</Button>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			{#each [
				{ l: m.stat_people(), v: stats.people, h: 'people', icon: Users },
				{ l: m.stat_living(), v: stats.living, h: 'people?status=living', icon: HeartHandshake },
				{ l: m.stat_pins(), v: stats.places, h: 'map', icon: MapPin },
				{ l: m.stat_photos(), v: stats.photos, h: 'people', icon: ImageIcon }
			] as s (s.l)}
				<a href={`/t/${current.id}/${s.h}`} class="group rounded-xl border p-4 transition-colors hover:bg-muted/40">
					<div class="flex items-center justify-between gap-2">
						<span class="text-2xl font-semibold tabular-nums">{s.v}</span>
						<s.icon class="size-4 text-muted-foreground transition-colors group-hover:text-foreground" />
					</div>
					<div class="mt-0.5 text-sm text-muted-foreground">{s.l}</div>
				</a>
			{/each}
		</div>

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.upcoming_title()}</Card.Title>
					<Card.Description>{m.upcoming_desc()}</Card.Description>
				</Card.Header>
				<Card.Content>
					{#if upcoming.length}
						<UpcomingList items={upcoming} />
					{:else}
						<p class="text-sm text-muted-foreground">{m.upcoming_empty()}</p>
					{/if}
				</Card.Content>
				<Card.Footer><Button variant="link" class="px-0" href={`/t/${current.id}/dates`}>{m.see_all()}</Button></Card.Footer>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{recent.length ? m.recent_title() : m.family_members()}</Card.Title>
					{#if home}
						<Card.Description>{m.home_person()}: {fullName(home)}</Card.Description>
					{/if}
				</Card.Header>
				<Card.Content>
					<Item.Group class="gap-1">
						{#each featured as p (p.id)}
							<Item.Root size="sm">
								{#snippet child({ props })}
									<a href={`/t/${current.id}/p/${p.id}`} {...props}>
										<Item.Media><PersonAvatar person={p} class="size-9" /></Item.Media>
										<Item.Content class="min-w-0">
											<Item.Title class="flex items-center gap-2 truncate">
												<span class="truncate">{fullName(p)}</span>
												{#if home?.id === p.id}<Badge variant="secondary" class="shrink-0 text-[11px]">{m.home_person()}</Badge>{/if}
											</Item.Title>
											<Item.Description class="truncate">{personSub(p)}</Item.Description>
										</Item.Content>
									</a>
								{/snippet}
							</Item.Root>
						{/each}
					</Item.Group>
				</Card.Content>
				<Card.Footer><Button variant="link" class="px-0" href={`/t/${current.id}/people`}>{m.see_all()}</Button></Card.Footer>
			</Card.Root>
		</div>

		<section class="space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-lg font-semibold tracking-tight">{m.tree_insights_title()}</h2>
				<div class="flex gap-1">
					<Button size="sm" variant={chartMode === 'donut' ? 'default' : 'outline'} onclick={() => (chartMode = 'donut')}>
						<PieChart class="size-3.5" />{m.chart_donut()}
					</Button>
					<Button size="sm" variant={chartMode === 'bar' ? 'default' : 'outline'} onclick={() => (chartMode = 'bar')}>
						<BarChart3 class="size-3.5" />{m.chart_bar()}
					</Button>
				</div>
			</div>
			<div class="grid grid-cols-1 gap-4 md:grid-cols-3">
				<Card.Root>
					<Card.Content class="p-4 sm:p-5">
						<DonutChart title={m.admin_chart_sex()} slices={sexSlices} mode={chartMode} />
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Content class="p-4 sm:p-5">
						<DonutChart title={m.admin_chart_living()} slices={livingSlices} mode={chartMode} />
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Content class="p-4 sm:p-5">
						<DonutChart title={m.chart_generations()} slices={generationSlices} mode={chartMode} />
					</Card.Content>
				</Card.Root>
			</div>
			<Card.Root>
				<Card.Header class="pb-3">
					<div class="flex items-center justify-between gap-2">
						<Card.Title class="flex items-center gap-2 text-base">
							<MapPin class="size-4 text-muted-foreground" />
							{m.domicile_distribution()}
						</Card.Title>
						{#if domiciles.rows.length}
							<Badge variant="secondary" class="tabular-nums">{domiciles.rows.length}</Badge>
						{/if}
					</div>
					<Card.Description>{m.domicile_distribution_desc()}</Card.Description>
				</Card.Header>
				<Card.Content>
					{#if domiciles.rows.length}
						<div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
							{#each domiciles.rows as row (row.name)}
								<a
									href={`/t/${current.id}/people?domicile=${encodeURIComponent(row.name)}`}
									class="group block rounded-lg border px-3 py-2 transition-colors hover:bg-muted/60"
								>
									<div class="flex items-center justify-between gap-2 text-sm">
										<span class="truncate font-medium group-hover:underline">{row.name}</span>
										<span class="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{row.count}</span>
									</div>
									<div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
										<div
											class="h-full rounded-full bg-primary/80 transition-all"
											style={`width: ${(row.count / domiciles.max) * 100}%`}
										></div>
									</div>
								</a>
							{/each}
						</div>
					{:else}
						<p class="text-sm text-muted-foreground">{m.domicile_empty()}</p>
					{/if}
				</Card.Content>
			</Card.Root>
		</section>
	{/if}
</div>

<PersonForm bind:open={formOpen} onsubmit={addFirst} />
