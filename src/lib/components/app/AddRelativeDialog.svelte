<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import FuzzyDateInput from './FuzzyDateInput.svelte';
	import PersonPicker from './PersonPicker.svelte';
	import type { FuzzyDate, Person } from '#lib/model/types.js';
	import { ancestorsOf, childrenOf, descendantIds, parentsOf, siblingsOf, spousesOf } from '#lib/model/graph.js';
	import { childFamilyOptions, newPerson, planAddRelative, upsert, type RelativeKind } from '#lib/db/plan.js';
	import type { Change } from '#lib/db/ops.js';
	import { fullName } from '#lib/model/names.js';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	let { open = $bindable(false), personId, kind }: { open?: boolean; personId: string; kind: RelativeKind } = $props();

	let tab = $state<'new' | 'existing' | 'bulk'>('new');
	let givenName = $state('');
	let surname = $state('');
	let sex = $state<Person['sex']>('U');
	let birth = $state<FuzzyDate | undefined>();
	let deceased = $state(false);
	let existingId = $state<string | undefined>();
	let bulk = $state('');
	let familyId = $state<string>('');
	let relation = $state<'biological' | 'adopted' | 'step' | 'foster'>('biological');
	let marriageDate = $state<FuzzyDate | undefined>();

	const person = $derived(current.graph.persons.get(personId));
	const familyOptions = $derived(kind === 'child' ? childFamilyOptions(current.graph, personId) : []);

	const existingSexFilter = $derived<Person['sex'][] | undefined>(
		kind === 'father'
			? ['M']
			: kind === 'mother'
				? ['F']
				: kind === 'spouse' && person
					? person.sex === 'M'
						? ['F']
						: person.sex === 'F'
							? ['M']
							: undefined
					: undefined
	);

	const excludeIds = $derived.by(() => {
		const g = current.graph;
		const ex = new Set<string>([personId]);
		for (const x of parentsOf(g, personId)) ex.add(x.id);
		for (const x of spousesOf(g, personId)) ex.add(x.id);
		for (const x of childrenOf(g, personId)) ex.add(x.id);
		for (const x of siblingsOf(g, personId)) ex.add(x.id);
		if (kind === 'father' || kind === 'mother' || kind === 'parent') {
			for (const id of descendantIds(g, personId)) ex.add(id);
		} else if (kind === 'child') {
			for (const id of ancestorsOf(g, personId)) ex.add(id);
		} else if (kind === 'spouse' || kind === 'sibling') {
			for (const id of descendantIds(g, personId)) ex.add(id);
			for (const id of ancestorsOf(g, personId)) ex.add(id);
		}
		return [...ex];
	});

	$effect(() => {
		if (!open) return;
		tab = 'new';
		givenName = '';
		surname = kind === 'child' && person?.surname && person.sex === 'M' ? person.surname : '';
		sex = kind === 'father' ? 'M' : kind === 'mother' ? 'F' : kind === 'spouse' && person ? (person.sex === 'M' ? 'F' : person.sex === 'F' ? 'M' : 'U') : 'U';
		birth = undefined;
		deceased = false;
		existingId = undefined;
		bulk = '';
		relation = 'biological';
		marriageDate = undefined;
		familyId = familyOptions[0]?.familyId ?? '';
	});

	const titles: Record<RelativeKind, () => string> = {
		father: m.add_father,
		mother: m.add_mother,
		parent: m.add_parent,
		spouse: m.add_spouse,
		child: m.add_child,
		sibling: m.add_sibling
	};

	function inheritClan(child: Person): Person {
		const p = person;
		if (!p?.clan || kind !== 'child') return child;
		// Batak marga follows the father, Minang suku follows the mother.
		if ((p.clan.system === 'marga' && p.sex === 'M') || (p.clan.system === 'suku' && p.sex === 'F')) return { ...child, clan: { ...p.clan } };
		return child;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const opts = {
			familyId: familyId || undefined,
			relation,
			...(kind === 'spouse' && marriageDate ? { marriage: { date: marriageDate } } : {})
		};
		let changes: Change[] = [];
		let label = '';
		if (tab === 'existing') {
			if (!existingId) return;
			changes = planAddRelative(current.graph, personId, kind, existingId, undefined, opts);
			label = fullName(current.graph.persons.get(existingId));
		} else if (tab === 'bulk') {
			const names = bulk.split('\n').map((s) => s.trim()).filter(Boolean);
			if (!names.length) return;
			const people = names.map((n) => inheritClan(newPerson({ givenName: n, sex: 'U' })));
			changes = planAddRelative(current.graph, personId, kind, people[0].id, people[0], opts);
			const fam = changes.find((c) => c.kind === 'family');
			const firstLink = fam?.patch[`children:${people[0].id}`] as { order?: number } | undefined;
			people.slice(1).forEach((p, i) => {
				changes.push(upsert('person', undefined, p));
				if (fam) fam.patch[`children:${p.id}`] = { relation, order: (firstLink?.order ?? 1) + i + 1 };
			});
			label = names.join(', ');
		} else {
			if (!givenName.trim()) return;
			const p = inheritClan(newPerson({ givenName: givenName.trim(), surname: surname.trim() || undefined, sex, living: !deceased, ...(birth ? { birth: { date: birth } } : {}) }));
			changes = planAddRelative(current.graph, personId, kind, p.id, p, opts);
			label = fullName(p);
		}
		if (await mutate(changes, { message: m.relative_added({ name: label }) })) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="min-w-0 sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{titles[kind]()}</Dialog.Title>
			{#if person}<Dialog.Description>{m.for_person({ name: fullName(person) })}</Dialog.Description>{/if}
		</Dialog.Header>
		<form onsubmit={submit} class="min-w-0 space-y-4">
			<Tabs.Root bind:value={tab} class="min-w-0">
				<Tabs.List class="grid w-full {kind === 'child' || kind === 'sibling' ? 'grid-cols-[1fr_1fr_1.4fr]' : 'grid-cols-2'}">
					<Tabs.Trigger value="new" class="px-1.5 text-[11px] min-[360px]:px-2 min-[360px]:text-xs sm:text-sm">{m.new_person()}</Tabs.Trigger>
					<Tabs.Trigger value="existing" class="px-1.5 text-[11px] min-[360px]:px-2 min-[360px]:text-xs sm:text-sm">{m.existing_person()}</Tabs.Trigger>
					{#if kind === 'child' || kind === 'sibling'}<Tabs.Trigger value="bulk" class="px-1.5 text-[11px] min-[360px]:px-2 min-[360px]:text-xs sm:text-sm">{m.many_at_once()}</Tabs.Trigger>{/if}
				</Tabs.List>
				<Tabs.Content value="new" class="min-w-0 pt-3">
					<Field.Group class="min-w-0">
						<div class="grid grid-cols-1 items-end gap-3 min-[340px]:grid-cols-2">
							<Field.Field class="min-w-0">
								<Field.Label for="ar-given">{m.given_name()}</Field.Label>
								<!-- svelte-ignore a11y_autofocus -->
								<Input id="ar-given" bind:value={givenName} autofocus autocapitalize="words" autocomplete="off" enterkeyhint="next" />
							</Field.Field>
							<Field.Field class="min-w-0">
								<Field.Label for="ar-surname">{m.surname()}</Field.Label>
								<Input id="ar-surname" bind:value={surname} autocapitalize="words" autocomplete="off" enterkeyhint="next" />
							</Field.Field>
						</div>
						{#if kind !== 'father' && kind !== 'mother'}
							<ToggleGroup.Root type="single" variant="outline" bind:value={sex} class="w-full">
								<ToggleGroup.Item value="M" class="flex-1 px-1.5 text-xs min-[360px]:text-sm">{m.sex_male()}</ToggleGroup.Item>
								<ToggleGroup.Item value="F" class="flex-1 px-1.5 text-xs min-[360px]:text-sm">{m.sex_female()}</ToggleGroup.Item>
								<ToggleGroup.Item value="U" class="flex-1 px-1.5 text-xs min-[360px]:text-sm">{m.sex_unknown()}</ToggleGroup.Item>
							</ToggleGroup.Root>
						{/if}
						<Field.Field class="min-w-0">
							<Field.Label for="ar-birth">{m.birth_date()}</Field.Label>
							<FuzzyDateInput id="ar-birth" bind:value={birth} />
						</Field.Field>
						<Field.Field orientation="horizontal">
							<Switch id="ar-deceased" bind:checked={deceased} />
							<Field.Label for="ar-deceased">{m.deceased()}</Field.Label>
						</Field.Field>
					</Field.Group>
				</Tabs.Content>
				<Tabs.Content value="existing" class="pt-3">
					<PersonPicker bind:value={existingId} exclude={excludeIds} sexFilter={existingSexFilter} />
				</Tabs.Content>
				<Tabs.Content value="bulk" class="pt-3">
					<Field.Field>
						<Field.Label for="ar-bulk">{m.one_name_per_line()}</Field.Label>
						<Textarea id="ar-bulk" rows={6} bind:value={bulk} placeholder={'Ahmad\nSiti\nYusuf'} autocapitalize="words" autocomplete="off" />
					</Field.Field>
				</Tabs.Content>
			</Tabs.Root>

			{#if kind === 'spouse'}
				<Field.Field class="min-w-0">
					<Field.Label for="ar-marriage">{m.marriage_date()}</Field.Label>
					<FuzzyDateInput id="ar-marriage" bind:value={marriageDate} />
				</Field.Field>
			{/if}

			{#if kind === 'child' && familyOptions.length > 1}
				<Field.Field>
					<Field.Label>{m.child_with()}</Field.Label>
					<Select.Root type="single" bind:value={familyId}>
						<Select.Trigger class="w-full">{familyOptions.find((f) => f.familyId === familyId)?.label || m.no_partner()}</Select.Trigger>
						<Select.Content>
							{#each familyOptions as f (f.familyId)}
								<Select.Item value={f.familyId}>{f.label || m.no_partner()}</Select.Item>
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
			{/if}
			{#if kind === 'child' || kind === 'father' || kind === 'mother' || kind === 'parent'}
				<Field.Field>
					<Field.Label>{m.relation_type()}</Field.Label>
					<Select.Root type="single" bind:value={relation}>
						<Select.Trigger class="w-full">{({ biological: m.rel_biological, adopted: m.rel_adopted, step: m.rel_step, foster: m.rel_foster })[relation]()}</Select.Trigger>
						<Select.Content>
							<Select.Item value="biological">{m.rel_biological()}</Select.Item>
							<Select.Item value="adopted">{m.rel_adopted()}</Select.Item>
							<Select.Item value="step">{m.rel_step()}</Select.Item>
							<Select.Item value="foster">{m.rel_foster()}</Select.Item>
						</Select.Content>
					</Select.Root>
				</Field.Field>
			{/if}
			<Dialog.Footer class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
				<Button type="button" variant="outline" onclick={() => (open = false)}>{m.cancel()}</Button>
				<Button type="submit">{current.isReader ? m.suggest() : m.save()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
