<script lang="ts">
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import { initials } from '#lib/model/names.js';
	import type { Person } from '#lib/model/types.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { mediaUrl } from '#lib/sync/media.js';
	import { cn } from '#lib/utils.js';

	let { person, class: className = '' }: { person: Person | undefined; class?: string } = $props();

	let src = $state<string | null>(null);
	$effect(() => {
		const mediaId = person?.photoMediaId;
		const treeId = current.id;
		src = null;
		if (!mediaId || !treeId) return;
		void mediaUrl(treeId, current.graph.media.get(mediaId), 'thumb').then((u) => (src = u));
	});

	const tone = $derived(
		person?.sex === 'M' ? 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100' : person?.sex === 'F' ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-100' : 'bg-muted text-muted-foreground'
	);
</script>

<Avatar.Root class={cn('size-10', className)}>
	{#if src}
		<Avatar.Image {src} alt="" class="object-cover" />
	{/if}
	<Avatar.Fallback class={cn('text-xs font-medium', tone)}>{initials(person)}</Avatar.Fallback>
</Avatar.Root>
