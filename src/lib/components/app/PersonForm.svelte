<script lang="ts">
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import FuzzyDateInput from './FuzzyDateInput.svelte';
	import TagInput from './TagInput.svelte';
	import PlacePicker from './PlacePicker.svelte';
	import type { Person } from '#lib/model/types.js';
	import { cleanFuzzyDate } from '#lib/model/fuzzy-date.js';
	import { fullName, normalizeName } from '#lib/model/names.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { lifeSpan } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		open = $bindable(false),
		person,
		initial,
		title,
		onsubmit
	}: {
		open?: boolean;
		person?: Person;
		initial?: Partial<Person>;
		title?: string;
		onsubmit: (p: Person) => Promise<void> | void;
	} = $props();

	let draft = $state<Person>({ id: '', givenName: '', sex: 'U', living: true, privacy: 'family' });
	let nick = $state<string[]>([]);
	let tags = $state<string[]>([]);
	let saving = $state(false);
	let more = $state(false);

	$effect(() => {
		if (!open) return;
		const base = person ? ($state.snapshot(person) as Person) : ({ id: '', givenName: '', sex: 'U', living: true, privacy: 'family', ...initial } as Person);
		base.birth ??= {};
		base.death ??= {};
		base.contacts ??= {};
		draft = structuredClone(base);
		nick = [...(base.nickname ?? [])];
		tags = [...(base.tags ?? [])];
		more = !!(person && (person.bio || person.clan || person.tags?.length || person.contacts?.phone || person.birthOrder || person.domicile || person.address));
	});

	const duplicates = $derived.by(() => {
		if (person || draft.givenName.trim().length < 3) return [];
		const key = normalizeName(fullName(draft));
		const y = draft.birth?.date?.y;
		return [...current.graph.persons.values()]
			.filter((p) => normalizeName(fullName(p)) === key && (!y || !p.birth?.date?.y || Math.abs(p.birth.date.y - y) <= 2))
			.slice(0, 3);
	});

	function clean(p: Person): Person {
		const out = structuredClone(p);
		out.givenName = out.givenName.trim();
		out.surname = out.surname?.trim() || undefined;
		out.nickname = [...nick];
		if (!out.nickname.length) delete out.nickname;
		out.tags = [...tags];
		if (!out.tags.length) delete out.tags;
		const bd = cleanFuzzyDate(out.birth?.date);
		out.birth = bd || out.birth?.placeId ? { ...(bd ? { date: bd } : {}), ...(out.birth?.placeId ? { placeId: out.birth.placeId } : {}) } : undefined;
		if (out.living) out.death = undefined;
		else {
			const dd = cleanFuzzyDate(out.death?.date);
			const d = { ...(dd ? { date: dd } : {}), ...(out.death?.placeId ? { placeId: out.death.placeId } : {}), ...(out.death?.burialPlaceId ? { burialPlaceId: out.death.burialPlaceId } : {}) };
			out.death = Object.keys(d).length ? d : undefined;
		}
		const c = Object.fromEntries(Object.entries(out.contacts ?? {}).filter(([, v]) => v?.trim()));
		out.contacts = Object.keys(c).length ? c : undefined;
		if (out.clan && !out.clan.name?.trim()) out.clan = undefined;
		const bo = Number(out.birthOrder);
		out.birthOrder = Number.isInteger(bo) && bo > 0 ? bo : undefined;
		out.domicile = out.domicile?.trim() || undefined;
		out.address = out.address?.trim() || undefined;
		out.bio = out.bio?.trim() || undefined;
		for (const k of Object.keys(out) as (keyof Person)[]) if (out[k] === undefined) delete out[k];
		return out;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!draft.givenName.trim()) return;
		saving = true;
		try {
			await onsubmit(clean($state.snapshot(draft) as Person));
			open = false;
		} finally {
			saving = false;
		}
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content side="right" class="w-full min-w-0 data-[side=right]:w-full gap-0 overflow-y-auto overflow-x-hidden overscroll-contain pt-[env(safe-area-inset-top)] pb-(--keyboard-inset,0px) sm:max-w-lg">
		<Sheet.Header>
			<Sheet.Title>{title ?? (person ? m.edit_person() : m.add_person())}</Sheet.Title>
			<Sheet.Description>{m.person_form_hint()}</Sheet.Description>
		</Sheet.Header>
		<form onsubmit={submit} class="min-w-0 space-y-5 px-4">
			<Field.Group class="min-w-0">
				<div class="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
					<Field.Field class="min-w-0">
						<Field.Label for="pf-given">{m.given_name()}</Field.Label>
						<!-- svelte-ignore a11y_autofocus -->
						<Input id="pf-given" bind:value={draft.givenName} required autofocus autocomplete="off" autocapitalize="words" enterkeyhint="next" />
					</Field.Field>
					<Field.Field class="min-w-0">
						<Field.Label for="pf-surname">{m.surname()}</Field.Label>
						<Input id="pf-surname" bind:value={draft.surname} autocomplete="off" autocapitalize="words" enterkeyhint="next" />
					</Field.Field>
				</div>
				{#if duplicates.length}
					<Alert.Root>
						<TriangleAlert />
						<Alert.Title>{m.possible_duplicate()}</Alert.Title>
						<Alert.Description>
							<ul class="mt-1 space-y-1">
								{#each duplicates as d (d.id)}
									<li><a class="underline" href={`/t/${current.id}/p/${d.id}`} onclick={() => (open = false)}>{fullName(d)}</a> {lifeSpan(d)}</li>
								{/each}
							</ul>
						</Alert.Description>
					</Alert.Root>
				{/if}
				<Field.Field>
					<Field.Label for="pf-nick">{m.nicknames()}</Field.Label>
					<TagInput id="pf-nick" bind:value={nick} placeholder={m.nicknames_ph()} />
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.sex()}</Field.Label>
					<ToggleGroup.Root type="single" variant="outline" bind:value={draft.sex} class="w-full">
						<ToggleGroup.Item value="M" class="flex-1">{m.sex_male()}</ToggleGroup.Item>
						<ToggleGroup.Item value="F" class="flex-1">{m.sex_female()}</ToggleGroup.Item>
						<ToggleGroup.Item value="U" class="flex-1">{m.sex_unknown()}</ToggleGroup.Item>
					</ToggleGroup.Root>
				</Field.Field>
			</Field.Group>

			<Separator />
			<Field.Group class="min-w-0">
				<Field.Field class="min-w-0">
					<Field.Label for="pf-bdate">{m.birth_date()}</Field.Label>
					{#if draft.birth}<FuzzyDateInput id="pf-bdate" bind:value={draft.birth.date} />{/if}
				</Field.Field>
				<Field.Field class="min-w-0">
					<Field.Label>{m.birth_place()}</Field.Label>
					{#if draft.birth}<PlacePicker bind:value={draft.birth.placeId} kind="birthplace" />{/if}
				</Field.Field>
				<Field.Field class="min-w-0">
					<Field.Label for="pf-domicile">{m.domicile()}</Field.Label>
					<Input id="pf-domicile" bind:value={draft.domicile} placeholder={m.domicile_ph()} autocapitalize="words" autocomplete="address-level2" />
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Switch id="pf-living" checked={!draft.living} onCheckedChange={(v) => (draft.living = !v)} />
					<Field.Label for="pf-living">{m.deceased()}</Field.Label>
				</Field.Field>
				{#if !draft.living && draft.death}
					<Field.Field class="min-w-0">
						<Field.Label for="pf-ddate">{m.death_date()}</Field.Label>
						<FuzzyDateInput id="pf-ddate" bind:value={draft.death.date} />
					</Field.Field>
					<Field.Field class="min-w-0">
						<Field.Label>{m.death_place()}</Field.Label>
						<PlacePicker bind:value={draft.death.placeId} />
					</Field.Field>
					<Field.Field class="min-w-0">
						<Field.Label>{m.burial_place()}</Field.Label>
						<PlacePicker bind:value={draft.death.burialPlaceId} kind="grave" />
					</Field.Field>
				{/if}
			</Field.Group>

			{#if !more}
				<Button type="button" variant="outline" class="w-full justify-between text-muted-foreground" onclick={() => (more = true)}>
					<span>{m.more_fields()}</span>
					<ChevronDown class="size-4" />
				</Button>
			{:else}
				<Separator />
				<Field.Group class="min-w-0">
					<div class="grid grid-cols-3 gap-3">
						<Field.Field>
							<Field.Label>{m.clan_system()}</Field.Label>
							<Select.Root type="single" value={draft.clan?.system ?? ''} onValueChange={(v) => (draft.clan = v ? { system: v as 'marga', name: draft.clan?.name ?? '' } : undefined)}>
								<Select.Trigger class="w-full">{draft.clan?.system === 'marga' ? 'Marga' : draft.clan?.system === 'suku' ? 'Suku' : draft.clan ? m.other() : '—'}</Select.Trigger>
								<Select.Content>
									<Select.Item value="">—</Select.Item>
									<Select.Item value="marga">Marga</Select.Item>
									<Select.Item value="suku">Suku</Select.Item>
									<Select.Item value="other">{m.other()}</Select.Item>
								</Select.Content>
							</Select.Root>
						</Field.Field>
						<Field.Field class="col-span-2">
							<Field.Label for="pf-clan">{m.clan_name()}</Field.Label>
							<Input id="pf-clan" value={draft.clan?.name ?? ''} disabled={!draft.clan} oninput={(e) => draft.clan && (draft.clan.name = e.currentTarget.value)} placeholder="Siregar, Piliang…" autocapitalize="words" autocomplete="off" />
						</Field.Field>
					</div>
					<Field.Field class="max-w-36">
						<Field.Label for="pf-birth-order">{m.birth_order()}</Field.Label>
						<Input
							id="pf-birth-order"
							type="number"
							min={1}
							max={99}
							inputmode="numeric"
							placeholder="1, 2, 3…"
							value={draft.birthOrder ?? ''}
							oninput={(e) => {
								const v = e.currentTarget.valueAsNumber;
								draft.birthOrder = Number.isFinite(v) && v > 0 ? Math.trunc(v) : undefined;
							}}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="pf-address">{m.home_address()}</Field.Label>
						<Textarea id="pf-address" rows={2} bind:value={draft.address} placeholder={m.home_address_ph()} />
					</Field.Field>
					<Field.Field>
						<Field.Label for="pf-bio">{m.biography()}</Field.Label>
						<Textarea id="pf-bio" rows={5} bind:value={draft.bio} placeholder={m.bio_ph()} />
					</Field.Field>
					<Field.Field>
						<Field.Label for="pf-tags">{m.tags()}</Field.Label>
						<TagInput id="pf-tags" bind:value={tags} placeholder={m.tags_ph()} autocapitalize="none" />
					</Field.Field>
					{#if draft.living && draft.contacts}
						<div class="grid grid-cols-2 gap-3">
							<Field.Field>
								<Field.Label for="pf-phone">{m.phone()}</Field.Label>
								<Input id="pf-phone" type="tel" inputmode="tel" autocomplete="off" placeholder="0812…" bind:value={draft.contacts.phone} />
							</Field.Field>
							<Field.Field>
								<Field.Label for="pf-email">Email</Field.Label>
								<Input id="pf-email" type="email" inputmode="email" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="nama@email.com" bind:value={draft.contacts.email} />
							</Field.Field>
						</div>
					{/if}
					<Field.Field orientation="horizontal">
						<Switch id="pf-private" checked={draft.privacy === 'private'} onCheckedChange={(v) => (draft.privacy = v ? 'private' : 'family')} />
						<Field.Content>
							<Field.Label for="pf-private">{m.private_person()}</Field.Label>
							<Field.Description>{m.private_person_help()}</Field.Description>
						</Field.Content>
					</Field.Field>
				</Field.Group>
			{/if}

			<div class="sticky bottom-0 -mx-4 flex gap-2 border-t bg-popover px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
				<Button type="button" variant="outline" class="flex-1" onclick={() => (open = false)}>{m.cancel()}</Button>
				<Button type="submit" class="flex-1" disabled={saving || !draft.givenName.trim()}>{current.isReader ? m.suggest() : m.save()}</Button>
			</div>
		</form>
	</Sheet.Content>
</Sheet.Root>
