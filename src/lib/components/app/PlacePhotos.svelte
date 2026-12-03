<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import MediaImage from './MediaImage.svelte';
	import { remove } from '#lib/db/plan.js';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import type { Media } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		placeId,
		editable = false,
		compact = false,
		extraPhotos = [],
		onremoveExtra
	}: {
		placeId: string;
		editable?: boolean;
		compact?: boolean;
		extraPhotos?: Media[];
		onremoveExtra?: (id: string) => void;
	} = $props();

	let viewing = $state<Media | null>(null);
	const savedPhotos = $derived([...current.graph.media.values()].filter((ph) => ph.placeId === placeId));
	const list = $derived([...savedPhotos, ...extraPhotos]);

	async function deletePhoto(item: Media) {
		if (extraPhotos.some((x) => x.id === item.id)) {
			onremoveExtra?.(item.id);
			viewing = null;
			return;
		}
		await mutate([remove('media', item.id)], { message: m.photo_deleted() });
		viewing = null;
	}
</script>

{#if list.length}
	<div class={compact ? 'mt-2 flex flex-wrap gap-1.5' : 'grid grid-cols-3 gap-2 sm:grid-cols-4'}>
		{#each list as ph (ph.id)}
			<button
				type="button"
				aria-label={ph.caption ?? m.photos()}
				class="{compact ? 'size-14' : 'aspect-square w-full'} overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
				onclick={() => (viewing = ph)}
			>
				<MediaImage media={ph} class="size-full object-cover" alt={ph.caption ?? ''} />
			</button>
		{/each}
	</div>
{/if}

<Dialog.Root open={!!viewing} onOpenChange={(o) => !o && (viewing = null)}>
	<Dialog.Content class="sm:max-w-3xl">
		{#if viewing}
			<MediaImage media={viewing} variant="full" class="max-h-[70dvh] w-full rounded-md object-contain" alt={viewing.caption ?? ''} />
			{#if editable && current.canEdit}
				<div class="flex justify-end">
					<Button variant="destructive" onclick={() => viewing && deletePhoto(viewing)}>{m.delete()}</Button>
				</div>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
