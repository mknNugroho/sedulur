<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Network from '@lucide/svelte/icons/network';
	import Upload from '@lucide/svelte/icons/upload';
	import Users from '@lucide/svelte/icons/users';
	import HeartHandshake from '@lucide/svelte/icons/heart-handshake';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import ImageIcon from '@lucide/svelte/icons/image';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { goto } from '$app/navigation';
	import { liveQuery } from 'dexie';
	import PersonForm from '#lib/components/app/PersonForm.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import UpcomingList from '#lib/components/app/UpcomingList.svelte';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { upcomingDates } from '#lib/calendar/upcoming.js';
	import { kinshipTerm, relate } from '#lib/kinship/kinship.js';
	import { personContext } from '#lib/search/search.js';
	import { newId, upsert } from '#lib/db/plan.js';
	import { db } from '#lib/db/db.js';
	import { fullName } from '#lib/model/names.js';
	import { lifeSpan } from '#lib/format.js';
	import type { Person } from '#lib/model/types.js';
	import { m } from '#lib/paraglide/messages.js';

	let formOpen = $state(false);
	const g = $derived(current.graph);
	const stats = $derived({
		people: g.persons.size,
		living: [...g.persons.values()].filter((p) => p.living).length,
		places: [...g.places.values()].filter((p) => p.lat !== undefined).length,
		photos: g.media.size
	});
	const upcoming = $derived(upcomingDates(g, { days: 30, hijri: settings.showHijri, javanese: settings.showJavanese }).slice(0, 8));
	const home = $derived(current.tree?.homePersonId ? g.persons.get(current.tree.homePersonId) : undefined);

	let recentIds = $state<string[]>([]);
	$effect(() => {
		const id = current.id;
		if (!id) return;
		const sub = liveQuery(async () => {
			const rows = await db.history.where('treeId').equals(id).reverse().limit(60).toArray();
			return [...new Set(rows.filter((r) => r.kind === 'person').map((r) => r.entityId))].slice(0, 6);
		}).subscribe((ids) => (recentIds = ids));
		return () => sub.unsubscribe();
	});
	const recent = $derived(recentIds.map((id) => g.persons.get(id)).filter((p): p is Person => !!p));
	const featured = $derived.by(() => {
		if (recent.length) return recent;
		const all = [...g.persons.values()];
		if (home) {
			const idx = all.findIndex((x) => x.id === home.id);
			if (idx > 0) all.unshift(...all.splice(idx, 1));
		}
		return all.slice(0, 6);
	});
	const personSub = (p: Person) => {
		const r = home && home.id !== p.id ? relate(g, home.id, p.id) : null;
		const rel = r && r.type !== 'none' && r.type !== 'self' ? kinshipTerm(g, home!.id, p.id, settings.vocab, r) : '';
		const ctx = rel ? '' : personContext(g, p.id);
		return [rel, lifeSpan(p), ctx].filter(Boolean).join(' · ');
	};

	async function addFirst(p: Person) {
		const person = { ...p, id: newId() };
		await mutate([upsert('person', undefined, person)], { message: m.person_added({ name: fullName(person) }) });
		if (current.tree && !current.tree.homePersonId && current.canEdit) await db.trees.update(current.tree.id, { homePersonId: person.id });
		await goto(`/t/${current.id}/p/${person.id}`);
	}
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	{#if !g.persons.size}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><UserPlus /></Empty.Media>
				<Empty.Title>{m.start_title()}</Empty.Title>
				<Empty.Description>{m.start_desc()}</Empty.Description>
			</Empty.Header>
			<Empty.Content class="flex-row flex-wrap justify-center">
				<Button onclick={() => (formOpen = true)} disabled={current.isReader}><UserPlus />{m.add_first_person()}</Button>
				<Button variant="outline" href={`/t/${current.id}/settings#import`}><Upload />{m.import_data()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h1 class="text-2xl font-semibold tracking-tight">{current.tree?.name}</h1>
			<div class="flex gap-2">
				<Button variant="outline" href={`/t/${current.id}/tree${home ? `?focus=${home.id}` : ''}`}><Network />{m.view_tree()}</Button>
				<Button onclick={() => (formOpen = true)}><UserPlus />{m.add_person()}</Button>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			{#each [
				{ l: m.stat_people(), v: stats.people, h: 'people', icon: Users },
				{ l: m.stat_living(), v: stats.living, h: 'people?status=living', icon: HeartHandshake },
				{ l: m.stat_pins(), v: stats.places, h: 'map', icon: MapPin },
				{ l: m.stat_photos(), v: stats.photos, h: 'people', icon: ImageIcon }
			] as s (s.l)}
				<a href={`/t/${current.id}/${s.h}`} class="group rounded-xl border p-4 transition-colors hover:bg-muted/40">
					<div class="flex items-center justify-between gap-2">
						<span class="text-2xl font-semibold tabular-nums">{s.v}</span>
						<s.icon class="size-4 text-muted-foreground transition-colors group-hover:text-foreground" />
					</div>
					<div class="mt-0.5 text-sm text-muted-foreground">{s.l}</div>
				</a>
			{/each}
		</div>

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.upcoming_title()}</Card.Title>
					<Card.Description>{m.upcoming_desc()}</Card.Description>
				</Card.Header>
				<Card.Content>
					{#if upcoming.length}
						<UpcomingList items={upcoming} />
					{:else}
						<p class="text-sm text-muted-foreground">{m.upcoming_empty()}</p>
					{/if}
				</Card.Content>
				<Card.Footer><Button variant="link" class="px-0" href={`/t/${current.id}/dates`}>{m.see_all()}</Button></Card.Footer>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{recent.length ? m.recent_title() : m.family_members()}</Card.Title>
					{#if home}
						<Card.Description>{m.home_person()}: {fullName(home)}</Card.Description>
					{/if}
				</Card.Header>
				<Card.Content>
					<Item.Group class="gap-1">
						{#each featured as p (p.id)}
							<Item.Root size="sm">
								{#snippet child({ props })}
									<a href={`/t/${current.id}/p/${p.id}`} {...props}>
										<Item.Media><PersonAvatar person={p} class="size-9" /></Item.Media>
										<Item.Content class="min-w-0">
											<Item.Title class="flex items-center gap-2 truncate">
												<span class="truncate">{fullName(p)}</span>
												{#if home?.id === p.id}<Badge variant="secondary" class="shrink-0 text-[11px]">{m.home_person()}</Badge>{/if}
											</Item.Title>
											<Item.Description class="truncate">{personSub(p)}</Item.Description>
										</Item.Content>
									</a>
								{/snippet}
							</Item.Root>
						{/each}
					</Item.Group>
				</Card.Content>
				<Card.Footer><Button variant="link" class="px-0" href={`/t/${current.id}/people`}>{m.see_all()}</Button></Card.Footer>
			</Card.Root>
		</div>
	{/if}
</div>

<PersonForm bind:open={formOpen} onsubmit={addFirst} />
