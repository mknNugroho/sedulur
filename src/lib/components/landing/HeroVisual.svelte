<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
	import { m } from '#lib/paraglide/messages.js';

	type Node = {
		id: string;
		x: number;
		y: number;
		w: number;
		initials: string;
		name: string;
		full: string;
		years: string;
		rel: string;
		place: string;
		sex: 'M' | 'F';
	};
	const H = 44;
	const nodes: Node[] = [
		{ id: 'umar', x: 82, y: 12, w: 116, initials: 'US', name: 'Umar Said', full: 'Umar Said', years: '±1918 – 1994', rel: 'Kakek', place: 'Kudus', sex: 'M' },
		{ id: 'aminah', x: 222, y: 12, w: 116, initials: 'AM', name: 'Aminah', full: 'Siti Aminah', years: '1925 – 2010', rel: 'Nenek', place: 'Demak', sex: 'F' },
		{ id: 'siti', x: 6, y: 108, w: 96, initials: 'SI', name: 'Siti S.', full: 'Siti Said', years: '1945', rel: 'Bude', place: 'Semarang', sex: 'F' },
		{ id: 'ahmad', x: 112, y: 108, w: 104, initials: 'AS', name: 'Ahmad Said', full: 'Ahmad Said', years: '1948', rel: 'Ayah', place: 'Kudus', sex: 'M' },
		{ id: 'rina', x: 226, y: 108, w: 96, initials: 'RS', name: 'Rina S.', full: 'Rina Siregar', years: '1955', rel: 'Ibu', place: 'Medan', sex: 'F' },
		{ id: 'yusuf', x: 332, y: 108, w: 82, initials: 'YU', name: 'Yusuf', full: 'Yusuf Said', years: '1953', rel: 'Paman', place: 'Surabaya', sex: 'M' },
		{ id: 'dimas', x: 82, y: 206, w: 116, initials: 'DS', name: 'Dimas Said', full: 'Dimas Said', years: '1980', rel: 'Kakak', place: 'Jakarta', sex: 'M' },
		{ id: 'laila', x: 222, y: 206, w: 116, initials: 'LS', name: 'Laila Said', full: 'Laila Said', years: '1985', rel: 'Fokus', place: 'Yogyakarta', sex: 'F' }
	];
	const lines = [
		'M198 34H222',
		'M210 34V82M54 82H373M54 82V108M164 82V108M373 82V108',
		'M216 130H226',
		'M221 130V180M140 180H280M140 180V206M280 180V206'
	];

	let activeId = $state('ahmad');
	const active = $derived(nodes.find((n) => n.id === activeId) ?? nodes[3]);
</script>

<div class="relative overflow-hidden rounded-2xl border bg-card shadow-sm">
	<div class="dots absolute inset-0"></div>
	<div class="relative space-y-3 p-3 sm:p-4">
		<div class="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-xs">
			<Search class="size-4 shrink-0 text-muted-foreground" />
			<span class="font-medium">joesoef</span>
			<button
				type="button"
				class="ml-auto inline-flex min-w-0 cursor-pointer items-center gap-1.5 truncate rounded-md bg-accent px-2 py-0.5 text-xs transition-colors hover:bg-accent/80"
				onclick={() => (activeId = 'yusuf')}
			>
				<span class="size-1.5 shrink-0 rounded-full bg-sky-500"></span>
				<span class="truncate">Yusuf · {m.child_of({ name: 'Umar Said' })}</span>
			</button>
		</div>

		<svg viewBox="0 0 420 262" class="w-full select-none" aria-label={m.hero_preview_note()}>
			{#each lines as d (d)}
				<path {d} fill="none" class="stroke-foreground/30" stroke-width="1.25" />
			{/each}
			{#each nodes as n (n.id)}
				{@const isFocus = n.id === activeId}
				<g
					transform="translate({n.x} {n.y})"
					class="cursor-pointer"
					role="button"
					tabindex="0"
					aria-label={`${n.full}, ${n.years}`}
					aria-pressed={isFocus}
					onclick={() => (activeId = n.id)}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							activeId = n.id;
						}
					}}
				>
					<rect
						width={n.w}
						height={H}
						rx="10"
						class="fill-background transition-colors {isFocus ? 'stroke-primary' : 'stroke-border hover:stroke-foreground/40'}"
						stroke-width={isFocus ? 2 : 1}
					/>
					<circle
						cx="18"
						cy="22"
						r="11"
						class={n.sex === 'M'
							? 'fill-sky-100 stroke-sky-500/50 dark:fill-sky-950 dark:stroke-sky-400/50'
							: 'fill-rose-100 stroke-rose-400/50 dark:fill-rose-950 dark:stroke-rose-400/50'}
						stroke-width="1"
					/>
					<text
						x="18"
						y="22.5"
						text-anchor="middle"
						dominant-baseline="central"
						class="text-[8px] font-semibold {n.sex === 'M' ? 'fill-sky-900 dark:fill-sky-100' : 'fill-rose-900 dark:fill-rose-100'}"
					>{n.initials}</text>
					<text x="34" y="18.5" class="fill-foreground text-[9.5px] font-semibold">{n.name}</text>
					<text x="34" y="31.5" class="fill-muted-foreground text-[8px]">{n.years}</text>
				</g>
			{/each}
		</svg>

		<div class="flex items-center justify-between gap-2 rounded-lg border bg-background/90 px-3 py-1.5 text-xs">
			<span class="min-w-0 truncate font-medium">
				{active.full}
				<span class="font-normal text-muted-foreground">· {active.rel} · {active.place}</span>
			</span>
			<span class="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">{m.hero_preview_note()}</span>
		</div>

		<div class="grid grid-cols-2 gap-2">
			<div class="flex min-w-0 items-center gap-2 rounded-lg border bg-background p-2.5 shadow-xs">
				<span class="grid size-8 shrink-0 place-items-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"><CalendarHeart class="size-4" /></span>
				<div class="min-w-0 text-xs leading-tight">
					<p class="truncate font-medium">{m.up_haul()} Mbah Umar</p>
					<p class="truncate text-muted-foreground">{m.in_days({ n: 3 })}</p>
				</div>
			</div>
			<div class="flex min-w-0 items-center gap-2 rounded-lg border bg-background p-2.5 shadow-xs">
				<span class="grid size-8 shrink-0 place-items-center rounded-md bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300"><MapPin class="size-4" /></span>
				<div class="min-w-0 text-xs leading-tight">
					<p class="truncate font-medium">{m.place_grave()} Mbah Umar</p>
					<p class="truncate text-muted-foreground">Kudus, Jawa Tengah</p>
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.dots {
		background: radial-gradient(circle at 1px 1px, color-mix(in oklch, var(--foreground) 10%, transparent) 1px, transparent 0) 0 0 / 20px 20px;
	}
</style>
