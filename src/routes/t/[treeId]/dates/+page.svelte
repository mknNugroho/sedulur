<script lang="ts">
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import UpcomingList from '#lib/components/app/UpcomingList.svelte';
	import { upcomingDates } from '#lib/calendar/upcoming.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	let days = $state('60');
	let tab = $state<'all' | 'birthday' | 'weton' | 'memorial'>('all');
	const all = $derived(upcomingDates(current.graph, { days: +days, hijri: settings.showHijri, javanese: settings.showJavanese }));
	const birthdays = $derived(all.filter((u) => u.kind === 'birthday'));
	const wetons = $derived(all.filter((u) => u.kind === 'weton'));
	const memorials = $derived(all.filter((u) => u.kind === 'haul' || u.kind === 'selamatan' || u.kind === 'death-anniversary'));
	const filtered = $derived(
		tab === 'all' ? all : tab === 'birthday' ? birthdays : tab === 'weton' ? wetons : memorials
	);
	const tabs = $derived([
		{ id: 'all' as const, label: m.all(), count: all.length },
		{ id: 'birthday' as const, label: m.birthdays(), count: birthdays.length },
		...(settings.showJavanese ? [{ id: 'weton' as const, label: 'Weton', count: wetons.length }] : []),
		{ id: 'memorial' as const, label: m.memorials(), count: memorials.length }
	]);
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-semibold tracking-tight">{m.nav_dates()}</h1>
		<Select.Root type="single" bind:value={days}>
			<Select.Trigger size="sm">{m.next_n_days({ n: days })}</Select.Trigger>
			<Select.Content>
				{#each ['7', '30', '60', '120', '365'] as d (d)}<Select.Item value={d}>{m.next_n_days({ n: d })}</Select.Item>{/each}
			</Select.Content>
		</Select.Root>
	</div>
	<div class="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:flex-wrap sm:gap-6">
		<Field.Field orientation="horizontal" class="w-auto">
			<Switch id="sh-hijri" bind:checked={settings.showHijri} />
			<Field.Label for="sh-hijri">{m.show_hijri()}</Field.Label>
		</Field.Field>
		<Field.Field orientation="horizontal" class="w-auto">
			<Switch id="sh-jawa" bind:checked={settings.showJavanese} />
			<Field.Label for="sh-jawa">{m.show_javanese()}</Field.Label>
		</Field.Field>
	</div>
	<div class="flex flex-wrap gap-1.5" role="tablist" aria-label={m.nav_dates()}>
		{#each tabs as t (t.id)}
			<button
				type="button"
				role="tab"
				aria-selected={tab === t.id}
				onclick={() => (tab = t.id)}
				class="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors {tab === t.id
					? 'border-primary bg-primary text-primary-foreground'
					: 'border-border bg-background hover:bg-muted'}"
			>
				<span>{t.label}</span>
				<span class="tabular-nums opacity-75">{t.count}</span>
			</button>
		{/each}
	</div>
	{#if filtered.length}
		<UpcomingList items={filtered} />
	{:else}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><CalendarHeart /></Empty.Media>
				<Empty.Title>{m.upcoming_empty()}</Empty.Title>
			</Empty.Header>
		</Empty.Root>
	{/if}
	<p class="text-xs text-muted-foreground">{m.calendar_note()}</p>
</div>
