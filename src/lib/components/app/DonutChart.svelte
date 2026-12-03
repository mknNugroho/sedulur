<script lang="ts">
	export type DonutSlice = {
		label: string;
		value: number;
		color: string;
	};

	let {
		title,
		slices,
		mode = 'donut',
		emptyLabel = '—'
	}: {
		title: string;
		slices: DonutSlice[];
		mode?: 'donut' | 'bar';
		emptyLabel?: string;
	} = $props();

	const total = $derived(slices.reduce((sum, s) => sum + s.value, 0));
	const maxVal = $derived(Math.max(1, ...slices.map((s) => s.value)));
	const radius = 36;
	const circumference = 2 * Math.PI * radius;

	const segments = $derived.by(() => {
		if (!total) return [];
		let offset = 0;
		return slices
			.filter((s) => s.value > 0)
			.map((s) => {
				const length = (s.value / total) * circumference;
				const seg = { ...s, length, offset };
				offset += length;
				return seg;
			});
	});
</script>

<div class="flex flex-col gap-3.5">
	<h3 class="text-sm font-medium">{title}</h3>
	{#if !total}
		<p class="text-xs text-muted-foreground">{emptyLabel}</p>
	{:else if mode === 'bar'}
		<div class="space-y-2.5">
			{#each slices as s (s.label)}
				{@const pct = Math.round((s.value / total) * 100)}
				<div class="space-y-1">
					<div class="flex items-center justify-between gap-2 text-xs">
						<span class="truncate text-muted-foreground">{s.label}</span>
						<span class="shrink-0 font-medium tabular-nums">
							{s.value} <span class="text-muted-foreground">({pct}%)</span>
						</span>
					</div>
					<div class="h-2 w-full overflow-hidden rounded-full bg-muted">
						<div
							class="h-full rounded-full transition-all"
							style="width: {s.value ? Math.max(4, Math.round((s.value / maxVal) * 100)) : 0}%; background-color: {s.color}"
						></div>
					</div>
				</div>
			{/each}
		</div>
	{:else}
		<div class="flex flex-wrap items-center gap-5">
			<div class="relative size-24 shrink-0">
				<svg viewBox="0 0 100 100" class="size-full -rotate-90" aria-hidden="true">
					<circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" stroke-width="14" class="text-muted" />
					{#each segments as seg (seg.label)}
						<circle
							cx="50"
							cy="50"
							r={radius}
							fill="none"
							stroke={seg.color}
							stroke-width="14"
							stroke-dasharray="{seg.length} {circumference - seg.length}"
							stroke-dashoffset={-seg.offset}
						/>
					{/each}
				</svg>
				<div class="absolute inset-0 flex items-center justify-center">
					<span class="text-base font-semibold tabular-nums">{total}</span>
				</div>
			</div>

			<ul class="min-w-0 flex-1 space-y-1.5 text-xs">
				{#each slices as s (s.label)}
					{@const pct = Math.round((s.value / total) * 100)}
					<li class="flex items-center justify-between gap-2">
						<span class="flex min-w-0 items-center gap-2">
							<span class="size-2.5 shrink-0 rounded-full" style="background-color: {s.color}"></span>
							<span class="truncate text-muted-foreground">{s.label}</span>
						</span>
						<span class="shrink-0 font-medium tabular-nums">
							{s.value} <span class="text-muted-foreground">({pct}%)</span>
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
