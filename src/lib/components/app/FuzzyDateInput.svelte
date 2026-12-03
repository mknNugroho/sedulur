<script lang="ts">
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import { cleanFuzzyDate, formatFuzzyDate, MONTH_NAMES } from '#lib/model/fuzzy-date.js';
	import type { FuzzyDate, Qualifier } from '#lib/model/types.js';
	import { formatHijri, utcDate, weton } from '#lib/calendar/calendar.js';
	import { loc } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		value = $bindable(),
		id,
		allowFuture = false
	}: { value: FuzzyDate | undefined; id?: string; placeholder?: string; allowFuture?: boolean } = $props();

	type Parts = { d: string; m: string; y: string };
	const str = (n?: number) => (n ? String(n) : '');

	let q = $state<Qualifier>(value?.qualifier ?? 'exact');
	let a = $state<Parts>({ d: str(value?.d), m: str(value?.m), y: str(value?.y) });
	let b = $state<Parts>({ d: str(value?.d2), m: str(value?.m2), y: str(value?.y2) });
	let yearTouched = $state(false);
	const legacyText = value?.text && !value.y ? value.text : undefined;

	const months = $derived(MONTH_NAMES[loc()]);
	const thisYear = new Date().getFullYear();
	const daysIn = (p: Parts) => (p.m ? new Date(Date.UTC(+p.y || 2000, +p.m, 0)).getUTCDate() : 31);
	const yearOk = (y: string) => !y || (/^\d{4}$/.test(y) && +y >= 1000 && +y <= thisYear + 1);

	function num(s: string) {
		return s ? +s : undefined;
	}

	function sync() {
		for (const p of [a, b]) {
			if (!p.m) p.d = '';
			if (p.d && +p.d > daysIn(p)) p.d = String(daysIn(p));
		}
		if (!yearOk(a.y) || (q === 'between' && !yearOk(b.y))) return;
		const next: FuzzyDate = { y: num(a.y), m: num(a.m), d: num(a.d) };
		if (q !== 'exact') next.qualifier = q;
		if (q === 'between') Object.assign(next, { y2: num(b.y), m2: num(b.m), d2: num(b.d) });
		value = cleanFuzzyDate(next);
	}

	function clearDate() {
		q = 'exact';
		a = { d: '', m: '', y: '' };
		b = { d: '', m: '', y: '' };
		yearTouched = false;
		value = undefined;
	}

	const hasAnyValue = $derived(!!(a.d || a.m || a.y || b.d || b.m || b.y));

	const keyOf = (p: Parts) => (+p.y || 0) * 10_000 + (+p.m || 0) * 100 + (+p.d || 0);
	const error = $derived.by(() => {
		if (yearTouched && (!yearOk(a.y) || (q === 'between' && !yearOk(b.y)))) return m.date_year_invalid();
		if (q === 'between' && a.y && b.y && keyOf(b) <= keyOf(a)) return m.date_range_invalid();
		if (!allowFuture && a.y && a.m && a.d && utcDate(+a.y, +a.m, +a.d).getTime() > Date.now()) return m.date_future();
		return null;
	});

	const summary = $derived.by(() => {
		if (!value?.y || (q === 'between' && !value.y2)) return '';
		const text = formatFuzzyDate(value, loc());
		if (q === 'exact' && value.m && value.d) {
			const date = utcDate(value.y, value.m, value.d);
			return `${text} · ${weton(date, loc()).label} · ${formatHijri(date, loc())}`;
		}
		return text;
	});

	const selectClass =
		'h-9 w-full min-w-0 appearance-none rounded-md border border-input bg-transparent pr-7 pl-2.5 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm dark:bg-input/30 dark:[color-scheme:dark] [&>option]:bg-popover [&>option]:text-popover-foreground';
	const inputClass =
		'h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 text-base tabular-nums shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30';
</script>

{#snippet row(p: Parts, rowId: string | undefined)}
	<div class="grid min-w-0 grid-cols-[3.75rem_minmax(0,1fr)_4.5rem] gap-1.5 min-[360px]:grid-cols-[4.25rem_minmax(0,1fr)_5.25rem] min-[360px]:gap-2">
		<div class="relative min-w-0">
			<select class={selectClass} aria-label={m.date_day()} value={p.d} disabled={!p.m} onchange={(e) => { p.d = e.currentTarget.value; sync(); }}>
				<option value="">{m.date_day()}</option>
				{#each { length: daysIn(p) } as _, i (i)}<option value={String(i + 1)}>{i + 1}</option>{/each}
			</select>
			<ChevronDown class="pointer-events-none absolute top-1/2 right-1.5 size-4 -translate-y-1/2 text-muted-foreground min-[360px]:right-2" />
		</div>
		<div class="relative min-w-0">
			<select class={selectClass} aria-label={m.date_month()} value={p.m} onchange={(e) => { p.m = e.currentTarget.value; sync(); }}>
				<option value="">{m.date_month()}</option>
				{#each months as name, i (name)}<option value={String(i + 1)}>{name}</option>{/each}
			</select>
			<ChevronDown class="pointer-events-none absolute top-1/2 right-1.5 size-4 -translate-y-1/2 text-muted-foreground min-[360px]:right-2" />
		</div>
		<input
			id={rowId}
			class={inputClass}
			aria-label={m.date_year()}
			aria-invalid={yearTouched && !yearOk(p.y)}
			placeholder={m.date_year()}
			inputmode="numeric"
			pattern="[0-9]*"
			maxlength="4"
			autocomplete="off"
			enterkeyhint="next"
			value={p.y}
			oninput={(e) => {
				p.y = e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '');
				if (p.y.length === 4 || !p.y) sync();
			}}
			onblur={() => {
				yearTouched = true;
				sync();
			}}
		/>
	</div>
{/snippet}

<div class="min-w-0 space-y-2">
	<div class="flex min-w-0 items-start gap-1.5">
		<ToggleGroup.Root
			type="single"
			variant="outline"
			size="sm"
			class="min-w-0 flex-1 flex-wrap justify-start"
			value={q}
			onValueChange={(v) => {
				if (!v) return;
				q = v as Qualifier;
				sync();
			}}
		>
			{#each [['exact', m.q_exact()], ['about', m.q_about()], ['before', m.q_before()], ['after', m.q_after()], ['between', m.q_between()]] as [k, label] (k)}
				<ToggleGroup.Item value={k} class="h-8 flex-1 basis-auto px-2 text-xs whitespace-nowrap">{label}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		{#if hasAnyValue}
			<button
				type="button"
				class="grid size-8 shrink-0 place-items-center rounded-md border border-input text-muted-foreground hover:bg-muted hover:text-foreground"
				aria-label={m.clear_date()}
				title={m.clear_date()}
				onclick={clearDate}
			>
				<X class="size-3.5" />
			</button>
		{/if}
	</div>
	{@render row(a, id)}
	{#if q === 'between'}
		<p class="text-xs text-muted-foreground">{m.date_until()}</p>
		{@render row(b, undefined)}
	{/if}
	{#if error}
		<p class="text-xs text-destructive">{error}</p>
	{:else if summary}
		<p class="text-xs text-muted-foreground">{summary}</p>
	{:else if legacyText}
		<p class="text-xs text-muted-foreground">{m.date_original({ text: legacyText })}</p>
	{/if}
</div>
