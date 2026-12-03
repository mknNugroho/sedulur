<script lang="ts">
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import { Button } from '#lib/components/ui/button/index.js';
	import { onboarding, type TipKey } from '#lib/stores/onboarding.svelte.js';
	import { cn } from '#lib/utils.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		tip,
		text,
		caret = 'up',
		caretClass = 'left-6',
		class: className = ''
	}: {
		tip: TipKey;
		text: string;
		caret?: 'up' | 'down';
		caretClass?: string;
		class?: string;
	} = $props();
</script>

{#if onboarding.showTip(tip)}
	<div
		role="note"
		data-tip={tip}
		class={cn(
			'relative flex animate-in items-start gap-3 rounded-xl bg-primary p-3 text-sm text-primary-foreground shadow-lg fade-in',
			caret === 'up' ? 'slide-in-from-top-1' : 'slide-in-from-bottom-1',
			className
		)}
	>
		<span
			class={cn(
				'absolute size-3 rotate-45 bg-primary',
				caret === 'up' ? '-top-1.5' : '-bottom-1.5',
				caretClass
			)}
		></span>
		<Lightbulb class="mt-0.5 size-4 shrink-0" />
		<p class="flex-1 text-pretty">{text}</p>
		<Button
			size="sm"
			variant="secondary"
			class="-my-1 shrink-0"
			onclick={() => onboarding.dismissTip(tip)}
		>
			{m.tip_got_it()}
		</Button>
	</div>
{/if}
