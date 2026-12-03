<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import X from '@lucide/svelte/icons/x';
	import FuzzyDateInput from './FuzzyDateInput.svelte';
	import PlacePicker from './PlacePicker.svelte';
	import PersonPicker from './PersonPicker.svelte';
	import type { EventType, LifeEvent } from '#lib/model/types.js';
	import { cleanFuzzyDate } from '#lib/model/fuzzy-date.js';
	import { newId, remove, upsert } from '#lib/db/plan.js';
	import { fullName } from '#lib/model/names.js';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { eventTypeLabel, EVENT_TYPES } from './labels';
	import { m } from '#lib/paraglide/messages.js';

	let { open = $bindable(false), event, personIds = [] }: { open?: boolean; event?: LifeEvent; personIds?: string[] } = $props();

	let draft = $state<LifeEvent>({ id: '', type: 'custom', title: '', personIds: [] });
	let adding = $state<string | undefined>();

	$effect(() => {
		if (!open) return;
		draft = event ? structuredClone($state.snapshot(event) as LifeEvent) : { id: newId(), type: 'custom', title: '', personIds: [...personIds] };
	});

	$effect(() => {
		if (adding && !draft.personIds.includes(adding)) draft.personIds.push(adding);
		adding = undefined;
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		const next = $state.snapshot(draft) as LifeEvent;
		next.title = next.title.trim() || eventTypeLabel(next.type);
		next.date = cleanFuzzyDate(next.date);
		if (!next.date) delete next.date;
		if (!next.placeId) delete next.placeId;
		if (!next.note?.trim()) delete next.note;
		if (await mutate([upsert('event', event, next)], { message: m.event_saved() })) open = false;
	}

	async function del() {
		if (event && (await mutate([remove('event', event.id)], { message: m.event_deleted() }))) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92dvh] min-w-0 overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{event ? m.edit_event() : m.new_event()}</Dialog.Title>
		</Dialog.Header>
		<form onsubmit={save} class="min-w-0 space-y-4">
			<Field.Group class="min-w-0">
				<Field.Field>
					<Field.Label>{m.event_type()}</Field.Label>
					<Select.Root type="single" value={draft.type} onValueChange={(v) => (draft.type = v as EventType)}>
						<Select.Trigger class="w-full">{eventTypeLabel(draft.type)}</Select.Trigger>
						<Select.Content>
							{#each EVENT_TYPES as t (t)}
								<Select.Item value={t}>{eventTypeLabel(t)}</Select.Item>
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label for="ev-title">{m.title()}</Field.Label>
					<Input id="ev-title" bind:value={draft.title} placeholder={m.event_title_ph()} autocapitalize="sentences" autocomplete="off" />
				</Field.Field>
				<Field.Field>
					<Field.Label for="ev-date">{m.date()}</Field.Label>
					<FuzzyDateInput id="ev-date" bind:value={draft.date} />
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.place()}</Field.Label>
					<PlacePicker bind:value={draft.placeId} />
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.people_involved()}</Field.Label>
					<div class="flex flex-wrap gap-1">
						{#each draft.personIds as pid (pid)}
							<Badge variant="secondary" class="gap-1">
								{fullName(current.graph.persons.get(pid))}
								<button type="button" aria-label={m.remove()} onclick={() => (draft.personIds = draft.personIds.filter((x) => x !== pid))}><X class="size-3" /></button>
							</Badge>
						{/each}
					</div>
					<PersonPicker bind:value={adding} exclude={draft.personIds} placeholder={m.add_person_to_event()} />
				</Field.Field>
				<Field.Field>
					<Field.Label for="ev-note">{m.note()}</Field.Label>
					<Textarea id="ev-note" rows={3} bind:value={draft.note} />
				</Field.Field>
			</Field.Group>
			<Dialog.Footer class="gap-2">
				{#if event}
					<Button type="button" variant="destructive" class="sm:mr-auto" onclick={del}>{m.delete()}</Button>
				{/if}
				<Button type="button" variant="outline" onclick={() => (open = false)}>{m.cancel()}</Button>
				<Button type="submit">{current.isReader ? m.suggest() : m.save()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
