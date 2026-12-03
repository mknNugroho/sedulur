<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import { toast } from 'svelte-sonner';
	import { cacheMediaBlobs, preparePhoto } from '#lib/sync/media.js';
	import { newId, upsert } from '#lib/db/plan.js';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import type { Media, Person } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		personIds = [],
		placeId,
		setProfileFor,
		label,
		onpending
	}: {
		personIds?: string[];
		placeId?: string;
		setProfileFor?: Person;
		label?: string;
		onpending?: (media: Media) => void;
	} = $props();
	let input: HTMLInputElement;
	let busy = $state(false);

	async function onchange() {
		const files = [...(input.files ?? [])];
		if (!files.length || !current.id) return;
		busy = true;
		try {
			for (const file of files) {
				const prepared = await preparePhoto(file);
				const media: Media = {
					id: newId(),
					mime: prepared.full.type,
					personIds,
					...(placeId ? { placeId } : {}),
					width: prepared.width,
					height: prepared.height
				};
				await cacheMediaBlobs(current.id, media.id, prepared.full, prepared.thumb);
				if (onpending) {
					onpending(media);
					continue;
				}
				const changes = [upsert('media', undefined, media)];
				if (setProfileFor && files.length === 1) changes.push(upsert('person', setProfileFor, { ...setProfileFor, photoMediaId: media.id }));
				await mutate(changes, { message: m.photo_added() });
			}
		} catch (e) {
			toast.error(m.photo_failed());
			console.error(e);
		} finally {
			busy = false;
			input.value = '';
		}
	}
</script>

<input bind:this={input} type="file" accept="image/*" multiple={!setProfileFor} class="hidden" {onchange} />
<Button variant="outline" size="sm" disabled={busy || current.isReader} onclick={() => input.click()}>
	<ImagePlus />
	{busy ? m.processing() : (label ?? m.add_photo())}
</Button>
