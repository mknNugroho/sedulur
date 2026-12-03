<script lang="ts">
	import type { Media } from '#lib/model/types.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { mediaUrl, type Variant } from '#lib/sync/media.js';
	import { Skeleton } from '#lib/components/ui/skeleton/index.js';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import { cn } from '#lib/utils.js';

	let { media, variant = 'thumb', class: className = '', alt = '' }: { media: Media; variant?: Variant; class?: string; alt?: string } = $props();
	let src = $state<string | null>(null);
	let status = $state<'loading' | 'ok' | 'missing'>('loading');

	$effect(() => {
		const id = current.id;
		const m = media;
		status = 'loading';
		if (!id) return;
		void mediaUrl(id, m, variant).then((u) => {
			src = u;
			status = u ? 'ok' : 'missing';
		});
	});
</script>

{#if status === 'loading'}
	<Skeleton class={cn('aspect-square', className)} />
{:else if status === 'ok' && src}
	<img {src} {alt} class={cn('object-cover', className)} loading="lazy" />
{:else}
	<div class={cn('grid aspect-square place-items-center bg-muted text-muted-foreground', className)}><ImageOff class="size-5" /></div>
{/if}
