<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Lock from '@lucide/svelte/icons/lock';
	import CloudCheck from '@lucide/svelte/icons/cloud-check';
	import Check from '@lucide/svelte/icons/check';
	import { m } from '#lib/paraglide/messages.js';

	const kinTerms = [
		['Budhe', 'Jawa'],
		['Uwa', 'Sunda'],
		['Etek', 'Minang'],
		['Namboru', 'Batak'],
		['Bibi', 'Indonesia'],
		['Aunt', 'English']
	];
	const people = [
		{ i: 'R', c: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' },
		{ i: 'D', c: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
		{ i: 'L', c: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
		{ i: 'Y', c: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' }
	];
</script>

{#snippet card(title: string, visual: import('svelte').Snippet)}
	<li class="flex flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-foreground/25">
		<div class="h-44 bg-muted/40 p-4" aria-hidden="true">{@render visual()}</div>
		<h3 class="border-t px-4 py-3 text-sm font-medium">{title}</h3>
	</li>
{/snippet}

{#snippet mapVisual()}
	<div class="relative h-full overflow-hidden rounded-lg border bg-[#eef3ea] dark:bg-[#1d2420]">
		<svg viewBox="0 0 300 140" preserveAspectRatio="xMidYMid slice" class="absolute inset-0 size-full">
			<path d="M-10 110 C60 90 90 130 160 112 S260 80 320 96 V150 H-10Z" class="fill-sky-200/70 dark:fill-sky-900/50" />
			<path d="M0 40 H300 M70 0 V140 M0 78 C80 70 150 86 300 60 M200 0 C190 50 220 90 210 140" class="stroke-white dark:stroke-white/15" stroke-width="5" fill="none" />
			<path d="M0 40 H300 M70 0 V140" class="stroke-amber-200 dark:stroke-amber-900/60" stroke-width="2" fill="none" />
		</svg>
		{#each [{ x: 22, y: 34, c: 'text-rose-500' }, { x: 62, y: 52, c: 'text-sky-600' }, { x: 80, y: 22, c: 'text-emerald-600' }] as p, i (i)}
			<MapPin class="absolute size-6 -translate-x-1/2 -translate-y-full fill-background {p.c}" style="left:{p.x}%;top:{p.y + 30}%" />
		{/each}
		<div class="absolute bottom-2 left-2 rounded-md border bg-background px-2 py-1 text-[11px] shadow-xs">
			<span class="font-medium">{m.place_grave()} Mbah Umar</span> · <span class="text-muted-foreground">{m.directions()}</span>
		</div>
	</div>
{/snippet}

{#snippet searchVisual()}
	<div class="space-y-2 text-xs">
		<div class="flex items-center gap-2 rounded-md border bg-background px-2.5 py-2 text-sm shadow-xs">
			<Search class="size-4 text-muted-foreground" />
			<span>Soekarno</span><span class="h-4 w-px animate-pulse bg-foreground"></span>
		</div>
		{#each [['S', 'Sukarno', m.born_in({ year: 1901 })], ['S', 'Sukarni', m.child_of({ name: 'Mbah Umar' })]] as [i, n, sub] (n)}
			<div class="flex items-center gap-2 rounded-md bg-background px-2.5 py-1.5">
				<span class="grid size-6 place-items-center rounded-full bg-muted text-[10px] font-medium">{i}</span>
				<span class="font-medium">{n}</span>
				<span class="truncate text-muted-foreground">{sub}</span>
			</div>
		{/each}
	</div>
{/snippet}

{#snippet kinVisual()}
	<div class="flex h-full flex-col justify-center gap-3">
		<div class="flex items-center justify-center gap-2 text-sm">
			<span class="rounded-md border bg-background px-2 py-1 font-medium">Dimas</span>
			<ArrowRight class="size-4 text-muted-foreground" />
			<span class="rounded-md border bg-background px-2 py-1 font-medium">Siti</span>
		</div>
		<div class="flex flex-wrap justify-center gap-1.5">
			{#each kinTerms as [t, lang] (t)}
				<span class="rounded-full border bg-background px-2 py-0.5 text-xs"><span class="font-medium">{t}</span> <span class="text-muted-foreground">{lang}</span></span>
			{/each}
		</div>
	</div>
{/snippet}

{#snippet datesVisual()}
	<ul class="space-y-1 text-xs">
		{#each [[m.up_weton({ weton: 'Jumat Legi' }), 'Ahmad', m.tomorrow()], [m.up_haul(), 'Mbah Umar', m.in_days({ n: 3 })], [m.up_birthday_n({ n: 40 }), 'Dimas', m.in_days({ n: 12 })]] as [what, who, when] (who)}
			<li class="flex items-center gap-2 rounded-md bg-background px-2.5 py-1.5 leading-tight">
				<div class="min-w-0 flex-1">
					<p class="truncate font-medium">{who}</p>
					<p class="truncate text-muted-foreground">{what}</p>
				</div>
				<span class="shrink-0 rounded-full bg-muted px-2 py-0.5">{when}</span>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet shareVisual()}
	<div class="flex h-full flex-col justify-center gap-3">
		<div class="flex -space-x-2">
			{#each people as p (p.i)}
				<span class="grid size-8 place-items-center rounded-full text-xs font-medium ring-2 ring-muted {p.c}">{p.i}</span>
			{/each}
		</div>
		<div class="rounded-md border bg-background p-2.5 text-xs shadow-xs">
			<p class="text-pretty">{m.vis_suggestion()}</p>
			<div class="mt-2 flex gap-1.5">
				<span class="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-primary-foreground"><Check class="size-3" />{m.approve()}</span>
				<span class="rounded-md border px-2 py-1">{m.reject()}</span>
			</div>
		</div>
	</div>
{/snippet}

{#snippet driveVisual()}
	<div class="flex h-full flex-col justify-center gap-2 text-xs">
		<div class="flex items-center justify-between rounded-md border bg-background px-2.5 py-1.5">
			<span class="font-medium">Bani Umar</span>
			<span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
				<CloudCheck class="size-3" />{m.sync_done()}
			</span>
		</div>
		<div class="flex items-center gap-2 rounded-md bg-background px-2.5 py-1.5 text-muted-foreground">
			<KeyRound class="size-3.5 shrink-0 text-amber-600" />
			<span class="truncate">{m.invite_code_title()}: <strong class="font-mono text-foreground">BANI-8K2</strong></span>
		</div>
		<div class="flex items-center gap-2 rounded-md bg-background px-2.5 py-1.5 text-muted-foreground">
			<Lock class="size-3.5 shrink-0 text-sky-600" />
			<span class="truncate">{m.public_share_badge()}</span>
		</div>
	</div>
{/snippet}

<ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
	{@render card(m.feat_map_t(), mapVisual)}
	{@render card(m.feat_search_t(), searchVisual)}
	{@render card(m.feat_kin_t(), kinVisual)}
	{@render card(m.feat_dates_t(), datesVisual)}
	{@render card(m.feat_share_t(), shareVisual)}
	{@render card(m.feat_drive_t(), driveVisual)}
</ul>
