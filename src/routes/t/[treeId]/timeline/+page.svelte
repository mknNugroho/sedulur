<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import History from '@lucide/svelte/icons/history';
	import { Button } from '#lib/components/ui/button/index.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { fullName } from '#lib/model/names.js';
	import { sortKey } from '#lib/model/fuzzy-date.js';
	import { fmtDate, placeName } from '#lib/format.js';
	import { eventTypeLabel } from '#lib/components/app/labels.js';
	import type { FuzzyDate } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	type Kind = 'birth' | 'marriage' | 'death' | 'event';
	type Row = { kind: Kind; date: FuzzyDate; label: string; href?: string; sub?: string };
	let kindFilter = $state<'all' | Kind>('all');
	const g = $derived(current.graph);
	const allRows = $derived.by(() => {
		const out: Row[] = [];
		for (const p of g.persons.values()) {
			const href = `/t/${current.id}/p/${p.id}`;
			if (p.birth?.date?.y) out.push({ kind: 'birth', date: p.birth.date, label: m.tl_x_born({ name: fullName(p) }), href, sub: placeName(g, p.birth.placeId) });
			if (p.death?.date?.y) out.push({ kind: 'death', date: p.death.date, label: m.tl_x_died({ name: fullName(p) }), href, sub: placeName(g, p.death.placeId) });
		}
		for (const f of g.families.values()) {
			if (!f.marriage?.date?.y) continue;
			const names = f.partnerIds.map((id) => fullName(g.persons.get(id))).join(' & ');
			out.push({ kind: 'marriage', date: f.marriage.date, label: m.tl_x_married({ names }), href: f.partnerIds[0] ? `/t/${current.id}/p/${f.partnerIds[0]}` : undefined, sub: placeName(g, f.marriage.placeId) });
		}
		for (const e of g.events.values()) {
			if (!e.date?.y) continue;
			out.push({ kind: 'event', date: e.date, label: e.title, sub: [eventTypeLabel(e.type), e.personIds.map((id) => fullName(g.persons.get(id))).join(', '), placeName(g, e.placeId)].filter(Boolean).join(' · '), href: e.personIds[0] ? `/t/${current.id}/p/${e.personIds[0]}` : undefined });
		}
		return out.sort((a, b) => sortKey(a.date) - sortKey(b.date));
	});
	const rows = $derived(kindFilter === 'all' ? allRows : allRows.filter((r) => r.kind === kindFilter));
	const span = $derived(rows.length ? `${rows[0].date.y}–${rows[rows.length - 1].date.y}` : '');
	const decades = $derived.by(() => {
		const map = new Map<number, Row[]>();
		for (const r of rows) {
			const d = Math.floor(r.date.y! / 10) * 10;
			(map.get(d) ?? map.set(d, []).get(d)!).push(r);
		}
		return [...map.entries()];
	});
	const filters = $derived([
		{ id: 'all' as const, label: m.all(), count: allRows.length },
		{ id: 'birth' as const, label: m.filter_births(), count: allRows.filter((r) => r.kind === 'birth').length },
		{ id: 'marriage' as const, label: m.filter_marriages(), count: allRows.filter((r) => r.kind === 'marriage').length },
		{ id: 'death' as const, label: m.filter_deaths(), count: allRows.filter((r) => r.kind === 'death').length },
		{ id: 'event' as const, label: m.filter_events(), count: allRows.filter((r) => r.kind === 'event').length }
	]);
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight">{m.nav_timeline()}</h1>
		{#if allRows.length}
			<p class="text-sm text-muted-foreground">{m.events_count({ n: rows.length })}{span ? ` · ${span}` : ''}</p>
		{/if}
	</div>
	{#if allRows.length}
		<div class="flex flex-wrap gap-1.5">
			{#each filters as f (f.id)}
				{#if f.id === 'all' || f.count > 0}
					<button
						type="button"
						aria-pressed={kindFilter === f.id}
						onclick={() => (kindFilter = f.id)}
						class="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors {kindFilter === f.id
							? 'border-primary bg-primary text-primary-foreground'
							: 'border-border bg-background hover:bg-muted'}"
					>
						<span>{f.label}</span>
						<span class="tabular-nums opacity-75">{f.count}</span>
					</button>
				{/if}
			{/each}
		</div>
	{/if}
	{#if !rows.length}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><History /></Empty.Media>
				<Empty.Title>{m.timeline_empty()}</Empty.Title>
			</Empty.Header>
			{#if kindFilter !== 'all'}
				<Empty.Content><Button variant="outline" onclick={() => (kindFilter = 'all')}>{m.show_all()}</Button></Empty.Content>
			{/if}
		</Empty.Root>
	{/if}
	{#each decades as [decade, items] (decade)}
		<section>
			<h2 class="sticky top-14 z-10 bg-background/95 py-1 text-sm font-semibold text-muted-foreground backdrop-blur">{m.decade({ n: decade })}</h2>
			<ol class="space-y-3 border-l pl-5">
				{#each items as r, i (i)}
					<li class="relative">
						<span class="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-background bg-foreground/60"></span>
						<div class="text-xs text-muted-foreground">{fmtDate(r.date)}</div>
						{#if r.href}<a href={r.href} class="font-medium hover:underline">{r.label}</a>{:else}<span class="font-medium">{r.label}</span>{/if}
						{#if r.sub}<div class="text-sm text-muted-foreground">{r.sub}</div>{/if}
					</li>
				{/each}
			</ol>
		</section>
	{/each}
</div>
