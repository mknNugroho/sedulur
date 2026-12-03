<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import Link2 from '@lucide/svelte/icons/link-2';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import { current } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { kinshipTerm, relate, VOCABS, type Vocab } from '#lib/kinship/kinship.js';
	import { fullName } from '#lib/model/names.js';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';

	let a = $state<string | undefined>(page.url.searchParams.get('a') ?? current.tree?.homePersonId);
	let b = $state<string | undefined>(page.url.searchParams.get('b') ?? undefined);
	const g = $derived(current.graph);
	const rel = $derived(a && b ? relate(g, a, b) : null);
	const pa = $derived(a ? g.persons.get(a) : undefined);
	const pb = $derived(b ? g.persons.get(b) : undefined);
	const termAll = $derived.by(() => {
		const x = a;
		const y = b;
		const r = rel;
		if (!r || !x || !y || r.type === 'self' || r.type === 'none') return [];
		return VOCABS.map((v) => ({ v, t: kinshipTerm(g, x, y, v.id, r), back: kinshipTerm(g, y, x, v.id) }));
	});
	const path = $derived(rel && 'path' in rel ? rel.path : []);
	const stepLabel = { parent: m.step_parent(), child: m.step_child(), spouse: m.step_spouse() };
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight">{m.nav_kinship()}</h1>
		<p class="text-sm text-muted-foreground">{m.kinship_desc()}</p>
	</div>
	<div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
		<Field.Field><Field.Label>{m.person_a()}</Field.Label><PersonPicker bind:value={a} /></Field.Field>
		<div class="flex justify-center sm:block">
			<Button variant="outline" size="icon" class="sm:variant-ghost" aria-label={m.swap()} title={m.swap()} onclick={() => ([a, b] = [b, a])}><ArrowLeftRight class="rotate-90 sm:rotate-0" /></Button>
		</div>
		<Field.Field><Field.Label>{m.person_b()}</Field.Label><PersonPicker bind:value={b} /></Field.Field>
	</div>
	<Field.Field class="max-w-xs">
		<Field.Label>{m.vocabulary()}</Field.Label>
		<Select.Root type="single" value={settings.vocab} onValueChange={(v) => (settings.vocab = v as Vocab)}>
			<Select.Trigger class="w-full">{VOCABS.find((v) => v.id === settings.vocab)?.label}</Select.Trigger>
			<Select.Content>{#each VOCABS as v (v.id)}<Select.Item value={v.id}>{v.label}</Select.Item>{/each}</Select.Content>
		</Select.Root>
	</Field.Field>

	{#if !pa || !pb}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><Link2 /></Empty.Media>
				<Empty.Title>{m.nav_kinship()}</Empty.Title>
				<Empty.Description>{m.kinship_empty_hint()}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else if rel?.type === 'self'}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><Link2 /></Empty.Media>
				<Empty.Description>{m.kinship_same_person()}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else if rel}
		<Card.Root>
			<Card.Content class="space-y-4 pt-6">
				<p class="text-lg text-pretty">
					<span class="font-semibold">{fullName(pb)}</span> {m.is_the()}
					<span class="inline-block rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">{kinshipTerm(g, a!, b!, settings.vocab, rel)}</span>
					{m.of_person()} <span class="font-semibold">{fullName(pa)}</span>
				</p>
				{#if path.length}
					<ol class="flex flex-wrap items-center gap-2 text-sm">
						<li class="flex items-center gap-1.5"><PersonAvatar person={pa} class="size-6" /><a class="hover:underline" href={`/t/${current.id}/p/${pa.id}`}>{fullName(pa)}</a></li>
						{#each path as s, i (i)}
							<li class="text-muted-foreground">→ {stepLabel[s.rel]} →</li>
							<li class="flex items-center gap-1.5"><PersonAvatar person={g.persons.get(s.to)} class="size-6" /><a class="hover:underline" href={`/t/${current.id}/p/${s.to}`}>{fullName(g.persons.get(s.to))}</a></li>
						{/each}
					</ol>
				{/if}
			</Card.Content>
		</Card.Root>
		{#if termAll.length}
			<Card.Root>
				<Card.Header><Card.Title>{m.in_all_languages()}</Card.Title></Card.Header>
				<Card.Content>
					<div class="overflow-x-auto">
						<table class="w-full text-xs sm:text-sm">
							<thead>
								<tr class="text-left text-muted-foreground">
									<th class="py-1.5 pr-3 font-medium">{m.vocabulary()}</th>
									<th class="py-1.5 pr-3 font-medium">{m.b_to_a()}</th>
									<th class="py-1.5 font-medium">{m.a_to_b()}</th>
								</tr>
							</thead>
							<tbody>
								{#each termAll as row (row.v.id)}
									<tr class="border-t">
										<td class="py-2 pr-3 text-muted-foreground whitespace-nowrap">{row.v.label}</td>
										<td class="py-2 pr-3 font-medium">{row.t}</td>
										<td class="py-2">{row.back}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<p class="mt-3 text-xs text-muted-foreground">{m.kinship_disclaimer()}</p>
				</Card.Content>
			</Card.Root>
		{/if}
	{/if}
</div>
