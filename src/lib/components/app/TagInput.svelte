<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { m } from '#lib/paraglide/messages.js';

	let {
		value = $bindable([]),
		id,
		placeholder,
		autocapitalize = 'words'
	}: { value: string[]; id?: string; placeholder?: string; autocapitalize?: 'words' | 'sentences' | 'none' } = $props();

	let draft = $state('');
	let input = $state<HTMLInputElement>();

	function add(raw = draft) {
		const parts = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
		const next = [...value];
		for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
		value = next;
		draft = '';
	}

	function onkeydown(e: KeyboardEvent) {
		if ((e.key === 'Enter' || e.key === ',') && draft.trim()) {
			e.preventDefault();
			add();
		} else if (e.key === 'Backspace' && !draft && value.length) {
			value = value.slice(0, -1);
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	class="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent px-1.5 py-1 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
	onclick={() => input?.focus()}
>
	{#each value as v, i (v)}
		<span class="inline-flex h-7 items-center gap-1 rounded-md bg-secondary pr-0.5 pl-2 text-sm">
			{v}
			<button
				type="button"
				class="grid size-6 place-items-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
				aria-label={`${m.remove()} ${v}`}
				onclick={(e) => {
					e.stopPropagation();
					value = value.filter((_, j) => j !== i);
				}}><X class="size-3.5" /></button
			>
		</span>
	{/each}
	<input
		bind:this={input}
		{id}
		bind:value={draft}
		{onkeydown}
		onblur={() => draft.trim() && add()}
		oninput={() => /[,;]/.test(draft) && add()}
		placeholder={value.length ? '' : placeholder}
		{autocapitalize}
		autocomplete="off"
		enterkeyhint="done"
		class="h-7 min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
	/>
</div>
