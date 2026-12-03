<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Network from '@lucide/svelte/icons/network';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Plus from '@lucide/svelte/icons/plus';
	import House from '@lucide/svelte/icons/house';
	import Merge from '@lucide/svelte/icons/merge';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Unlink from '@lucide/svelte/icons/unlink';
	import Navigation from '@lucide/svelte/icons/navigation';
	import Phone from '@lucide/svelte/icons/phone';
	import Mail from '@lucide/svelte/icons/mail';
	import Lock from '@lucide/svelte/icons/lock';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import Star from '@lucide/svelte/icons/star';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { liveQuery } from 'dexie';
	import PersonForm from '#lib/components/app/PersonForm.svelte';
	import Tip from '#lib/components/app/Tip.svelte';
	import PersonAvatar from '#lib/components/app/PersonAvatar.svelte';
	import PersonPicker from '#lib/components/app/PersonPicker.svelte';
	import AddRelativeDialog from '#lib/components/app/AddRelativeDialog.svelte';
	import EventForm from '#lib/components/app/EventForm.svelte';
	import FuzzyDateInput from '#lib/components/app/FuzzyDateInput.svelte';
	import PlacePicker from '#lib/components/app/PlacePicker.svelte';
	import MapView, { type MapPoint } from '#lib/components/app/MapView.svelte';
	import PhotoUpload from '#lib/components/app/PhotoUpload.svelte';
	import MediaImage from '#lib/components/app/MediaImage.svelte';
	import PlacePhotos from '#lib/components/app/PlacePhotos.svelte';
	import { eventTypeLabel, patchSummary } from '#lib/components/app/labels.js';
	import { current, mutate } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { childrenOf, parentsOf, siblingsOf, type Graph } from '#lib/model/graph.js';
	import { fullName } from '#lib/model/names.js';
	import { sortKey } from '#lib/model/fuzzy-date.js';
	import { age, deceasedLabel, fmtDate, lifeSpan, placeLabel, relativeTime } from '#lib/format.js';
	import { planDeletePerson, planMergePersons, planUnlink, remove, upsert, type RelativeKind } from '#lib/db/plan.js';
	import { kinshipTerm } from '#lib/kinship/kinship.js';
	import { formatHijri, formatJavanese, fuzzyToUtc } from '#lib/calendar/calendar.js';
	import { directionsUrl } from '#lib/geo/geo.js';
	import { db, type HistoryRow } from '#lib/db/db.js';
	import { loc } from '#lib/i18n.js';
	import type { Family, FuzzyDate, LifeEvent, Media, Person } from '#lib/model/types.js';
	import type { PageProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';

	let { params }: PageProps = $props();

	const g = $derived(current.graph);
	const p = $derived(g.persons.get(params.personId));
	const base = $derived(`/t/${params.treeId}`);

	let editOpen = $state(false);
	let relOpen = $state(false);
	let relKind = $state<RelativeKind>('child');
	let eventOpen = $state(false);
	let editingEvent = $state<LifeEvent | undefined>();
	let deleteOpen = $state(false);
	let mergeOpen = $state(false);
	let mergeWith = $state<string | undefined>();
	let photo = $state<Media | null>(null);
	let familyOpen = $state(false);
	let editingFamily = $state<Family | null>(null);
	let famKind = $state<Family['kind']>('married');
	let famMarriageDate = $state<FuzzyDate | undefined>();
	let famMarriagePlaceId = $state<string | undefined>();
	let famDivorceDate = $state<FuzzyDate | undefined>();
	let savingFamily = $state(false);

	function openFamilyEdit(f: Family) {
		editingFamily = f;
		famKind = f.kind;
		famMarriageDate = f.marriage?.date;
		famMarriagePlaceId = f.marriage?.placeId;
		famDivorceDate = f.divorce?.date;
		familyOpen = true;
	}

	async function saveFamily(e: SubmitEvent) {
		e.preventDefault();
		if (!editingFamily || savingFamily) return;
		savingFamily = true;
		try {
			const marriage =
				famMarriageDate || famMarriagePlaceId
					? {
							...(famMarriageDate ? { date: famMarriageDate } : {}),
							...(famMarriagePlaceId ? { placeId: famMarriagePlaceId } : {})
						}
					: undefined;
			const divorce = famDivorceDate ? { date: famDivorceDate } : undefined;
			const next: Family = {
				...editingFamily,
				kind: famKind,
				marriage,
				divorce
			};
			if (await mutate([upsert('family', editingFamily, next)], { message: m.saved() })) {
				familyOpen = false;
			}
		} finally {
			savingFamily = false;
		}
	}

	function waUrl(phone?: string): string | null {
		if (!phone) return null;
		const digits = phone.replace(/\D/g, '');
		if (!digits) return null;
		const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
		return `https://wa.me/${normalized}`;
	}

	function addRel(k: RelativeKind) {
		relKind = k;
		relOpen = true;
	}

	const parents = $derived(p ? parentsOf(g, p.id) : []);
	const father = $derived(parents.find((x) => x.sex === 'M'));
	const mother = $derived(parents.find((x) => x.sex === 'F'));
	const siblings = $derived(p ? siblingsOf(g, p.id) : []);
	const unions = $derived(
		p
			? (g.familiesAsPartner.get(p.id) ?? []).map((f) => ({
					family: f,
					spouse: f.partnerIds.filter((x) => x !== p.id).map((x) => g.persons.get(x)).find(Boolean),
					children: f.children.map((c) => ({ ...c, person: g.persons.get(c.personId) })).filter((c) => c.person)
				}))
			: []
	);
	const events = $derived(p ? [...g.events.values()].filter((e) => e.personIds.includes(p.id)) : []);
	const photos = $derived(p ? [...g.media.values()].filter((x) => x.personIds.includes(p.id)) : []);
	const home = $derived(current.tree?.homePersonId);
	const claimedId = $derived(current.tree?.claimedPersonId);
	const relationToMe = $derived(p && claimedId && claimedId !== p.id && g.persons.has(claimedId) ? kinshipTerm(g, claimedId, p.id, settings.vocab) : '');
	const relationToHome = $derived(p && home && home !== p.id && home !== claimedId && g.persons.has(home) ? kinshipTerm(g, home, p.id, settings.vocab) : '');

	type TimelineItem = { date?: FuzzyDate; label: string; sub?: string; event?: LifeEvent };
	const timeline = $derived.by(() => {
		if (!p) return [];
		const items: TimelineItem[] = [];
		if (p.birth) items.push({ date: p.birth.date, label: m.tl_born(), sub: placeLabel(p.birth.placeId ? g.places.get(p.birth.placeId) : undefined) });
		for (const u of unions) {
			if (u.family.marriage || u.spouse) items.push({ date: u.family.marriage?.date, label: u.spouse ? m.tl_married({ name: fullName(u.spouse) }) : m.tl_union() });
			for (const c of u.children) items.push({ date: c.person!.birth?.date, label: m.tl_child_born({ name: fullName(c.person) }) });
			if (u.family.divorce) items.push({ date: u.family.divorce.date, label: m.tl_divorced() });
		}
		for (const e of events) items.push({ date: e.date, label: e.title || eventTypeLabel(e.type), sub: [eventTypeLabel(e.type), placeLabel(e.placeId ? g.places.get(e.placeId) : undefined)].filter(Boolean).join(' · '), event: e });
		if (!p.living) items.push({ date: p.death?.date, label: m.tl_died(), sub: placeLabel(p.death?.placeId ? g.places.get(p.death.placeId) : undefined) });
		return items.sort((a, b) => sortKey(a.date) - sortKey(b.date));
	});

	const points = $derived.by((): MapPoint[] => {
		if (!p) return [];
		const ids: [string | undefined, string][] = [
			[p.birth?.placeId, m.tl_born()],
			[p.death?.placeId, m.tl_died()],
			[p.death?.burialPlaceId, m.burial_place()],
			...events.map((e) => [e.placeId, e.title] as [string | undefined, string])
		];
		const seen = new Set<string>();
		return ids.flatMap(([id, label]) => {
			const pl = id ? g.places.get(id) : undefined;
			if (!pl || pl.lat === undefined || pl.lng === undefined || seen.has(pl.id)) return [];
			seen.add(pl.id);
			return [{ id: pl.id, lat: pl.lat, lng: pl.lng!, label: `${label}: ${pl.name}`, kind: pl.kind }];
		});
	});

	let history = $state<HistoryRow[]>([]);
	$effect(() => {
		const id = params.personId;
		const tid = params.treeId;
		const sub = liveQuery(() => db.history.where('[treeId+entityId]').equals([tid, id]).reverse().limit(20).toArray()).subscribe((h) => (history = h));
		return () => sub.unsubscribe();
	});

	async function save(next: Person) {
		await mutate([upsert('person', p, { ...next, id: p!.id })], { message: m.saved() });
	}

	async function del() {
		if (!p) return;
		const name = fullName(p);
		if (await mutate(planDeletePerson(g, p.id), { message: m.person_deleted({ name }) })) await goto(`${base}/people`);
	}

	async function merge() {
		if (!p || !mergeWith) return;
		if (await mutate(planMergePersons(g, p.id, mergeWith), { message: m.merged() })) mergeOpen = false;
	}

	async function unlink(otherId: string, kind: 'parent' | 'spouse' | 'child') {
		if (p) await mutate(planUnlink(g, p.id, otherId, kind), { message: m.unlinked() });
	}

	async function setHome() {
		if (p && current.tree) {
			await db.trees.update(current.tree.id, { homePersonId: p.id });
		}
	}

	async function toggleClaim() {
		if (!p || !current.tree) return;
		const nextId = claimedId === p.id ? undefined : p.id;
		if (current.tree.role !== 'local') {
			try {
				const res = await fetch(`/api/trees/${current.tree.id}/claim`, {
					method: 'PATCH',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ personId: nextId ?? null })
				});
				if (!res.ok) throw new Error(`${res.status}`);
			} catch {
				toast.error(m.load_failed());
				return;
			}
		}
		await db.trees.update(current.tree.id, { claimedPersonId: nextId });
		toast.success(nextId ? m.claimed_me_saved() : m.unclaimed_me_saved());
	}

	async function setProfilePhoto(mediaItem: Media) {
		if (p) await mutate([upsert('person', p, { ...p, photoMediaId: mediaItem.id })], { message: m.profile_photo_set() });
	}

	async function deletePhoto(mediaItem: Media) {
		const changes = [remove('media', mediaItem.id)];
		if (p?.photoMediaId === mediaItem.id) changes.push(upsert('person', p, { ...p, photoMediaId: undefined }));
		await mutate(changes, { message: m.photo_deleted() });
		photo = null;
	}

	function calendars(d: FuzzyDate | undefined) {
		const date = fuzzyToUtc(d);
		if (!date) return '';
		const parts: string[] = [];
		if (settings.showJavanese) parts.push(formatJavanese(date, loc()));
		if (settings.showHijri) parts.push(formatHijri(date, loc()));
		return parts.join(' · ');
	}

	function relativeLabel(g: Graph, other: Person) {
		return p ? kinshipTerm(g, p.id, other.id, settings.vocab) : '';
	}
</script>

{#snippet personRow(x: Person, sub: string, unlinkKind?: 'parent' | 'spouse' | 'child')}
	<Item.Root size="sm" class="relative min-h-12 px-2 has-[a:hover]:bg-muted/50">
		<Item.Media><PersonAvatar person={x} class="size-9" /></Item.Media>
		<Item.Content class="min-w-0">
			<Item.Title class="flex items-center gap-1.5 truncate">
				<a href={`${base}/p/${x.id}`} class="truncate after:absolute after:inset-0 after:rounded-md">{fullName(x)}</a>
				{#if !x.living}<Badge variant="outline" class="shrink-0 text-[10px]">{deceasedLabel(x.sex)}</Badge>{/if}
			</Item.Title>
			<Item.Description class="truncate">{[sub, lifeSpan(x)].filter(Boolean).join(' · ')}</Item.Description>
		</Item.Content>
		{#if unlinkKind && current.canEdit}
			<Item.Actions class="relative z-10">
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}<Button {...props} variant="ghost" size="icon-sm" aria-label={m.more()}><Ellipsis /></Button>{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end">
						<DropdownMenu.Item onclick={() => unlink(x.id, unlinkKind)}><Unlink />{m.unlink()}</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</Item.Actions>
		{/if}
	</Item.Root>
{/snippet}

{#if !p}
	<Empty.Root class="m-4 w-auto sm:m-6 border">
		<Empty.Header>
			<Empty.Title>{m.person_not_found()}</Empty.Title>
		</Empty.Header>
		<Empty.Content><Button href={`${base}/people`}>{m.nav_people()}</Button></Empty.Content>
	</Empty.Root>
{:else}
	<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
		<header class="flex flex-wrap items-start gap-x-4 gap-y-3">
			<PersonAvatar person={p} class="size-16 text-lg sm:size-20" />
			<div class="min-w-0 flex-1 basis-48 space-y-1">
				<h1 class="text-xl font-semibold tracking-tight text-balance sm:text-2xl">{fullName(p)}</h1>
				{#if p.nickname?.length}<p class="text-muted-foreground">{p.nickname.join(' · ')}</p>{/if}
				<div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
					{#if lifeSpan(p)}<span>{lifeSpan(p)}</span>{/if}
					{#if age(p) !== null}<span>· {p.living ? m.age_years({ n: age(p)! }) : m.died_at_age({ n: age(p)! })}</span>{/if}
					{#if p.clan}<Badge variant="secondary">{p.clan.system === 'other' ? '' : p.clan.system === 'marga' ? 'Marga ' : 'Suku '}{p.clan.name}</Badge>{/if}
					{#if p.birthOrder}<Badge variant="outline">{m.birth_order()} {p.birthOrder}</Badge>{/if}
					{#if !p.living}<Badge variant="secondary">{deceasedLabel(p.sex)}</Badge>{/if}
					{#if p.privacy === 'private'}<Badge variant="outline"><Lock class="size-3" />{m.private_badge()}</Badge>{/if}
					{#if home === p.id}<Badge><Star class="size-3" />{m.home_person()}</Badge>{/if}
					{#if claimedId === p.id}<Badge variant="default"><UserCheck class="size-3" />{m.claimed_me_badge()}</Badge>{/if}
				</div>
				{#if relationToMe}
					<p class="text-sm"><span class="text-muted-foreground">{m.relation_to_you()}</span> <span class="font-medium">{relationToMe}</span></p>
				{/if}
				{#if relationToHome}
					<p class="text-sm"><span class="text-muted-foreground">{m.relation_to({ name: fullName(g.persons.get(home!)) })}</span> <span class="font-medium">{relationToHome}</span></p>
				{/if}
			</div>
			<div class="flex w-full gap-2 sm:w-auto">
				<Button class="flex-1 sm:flex-none" onclick={() => (editOpen = true)}><Pencil />{current.isReader ? m.suggest_edit() : m.edit()}</Button>
				<Button variant="outline" class="flex-1 sm:flex-none" href={`${base}/tree?focus=${p.id}`}><Network />{m.nav_tree()}</Button>
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}<Button {...props} variant="outline" size="icon" aria-label={m.more()}><Ellipsis /></Button>{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end">
						<DropdownMenu.Item onclick={toggleClaim}>
							<UserCheck />{claimedId === p.id ? m.unclaim_me() : m.claim_me()}
						</DropdownMenu.Item>
						<DropdownMenu.Item onclick={setHome}><House />{m.set_home_person()}</DropdownMenu.Item>
						<DropdownMenu.Item onclick={() => (eventOpen = true)}><CalendarPlus />{m.add_event()}</DropdownMenu.Item>
						{#if current.canEdit}
							<DropdownMenu.Item onclick={() => (mergeOpen = true)}><Merge />{m.merge_with()}</DropdownMenu.Item>
							<DropdownMenu.Separator />
							<DropdownMenu.Item variant="destructive" onclick={() => (deleteOpen = true)}><Trash />{m.delete()}</DropdownMenu.Item>
						{/if}
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>
		</header>

		<div class="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
			{#each [['father', m.add_father_short(), !father], ['mother', m.add_mother_short(), !mother], ['spouse', m.add_spouse_short(), true], ['child', m.add_child_short(), true], ['sibling', m.add_sibling_short(), true]] as const as [k, label, show] (k)}
				{#if show}<Button size="sm" variant="secondary" class="shrink-0" onclick={() => addRel(k)}><Plus />{label}</Button>{/if}
			{/each}
		</div>
		{#if current.canEdit && !current.tree?.demo && parents.length + unions.length === 0}
			<Tip tip="add-relative" text={m.tip_add_relative()} class="-mt-1" />
		{/if}

		<div class="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[1.1fr_1fr]">
			<div class="space-y-4 sm:space-y-6">
				<Card.Root>
					<Card.Header><Card.Title>{m.family()}</Card.Title></Card.Header>
					<Card.Content class="space-y-4">
						<section>
							<h3 class="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{m.parents()}</h3>
							{#each parents as x (x.id)}{@render personRow(x, relativeLabel(g, x), 'parent')}{:else}<p class="px-2 text-sm text-muted-foreground">{m.none_yet()}</p>{/each}
						</section>
						{#each unions as u (u.family.id)}
							<section>
								<div class="mb-1 flex flex-wrap items-center gap-1.5">
									<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
										{u.spouse ? m.spouse() : m.children_without_partner()}
										{#if u.family.marriage?.date}
											<span class="normal-case">· {m.married_on({ date: fmtDate(u.family.marriage.date) })}</span>
										{/if}
										{#if u.family.marriage?.placeId}
											<span class="normal-case">· {placeLabel(g.places.get(u.family.marriage.placeId))}</span>
										{/if}
										{#if u.family.divorce?.date}
											<span class="normal-case">· {m.tl_divorced()} {fmtDate(u.family.divorce.date)}</span>
										{/if}
									</h3>
									{#if u.spouse}
										<Button size="sm" variant="ghost" class="ml-auto h-6 px-2 text-xs text-muted-foreground" onclick={() => openFamilyEdit(u.family)}>
											<Pencil class="size-3" />{m.edit()}
										</Button>
									{/if}
								</div>
								{#if u.spouse}{@render personRow(u.spouse, relativeLabel(g, u.spouse), 'spouse')}{/if}
								<div class="ml-4 border-l pl-2">
									{#each u.children as c (c.personId)}
										{@render personRow(c.person!, [relativeLabel(g, c.person!), c.relation !== 'biological' ? { adopted: m.rel_adopted(), step: m.rel_step(), foster: m.rel_foster(), biological: '' }[c.relation] : ''].filter(Boolean).join(' · '), 'child')}
									{/each}
								</div>
							</section>
						{/each}
						{#if siblings.length}
							<section>
								<h3 class="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{m.siblings()}</h3>
								{#each siblings as s (s.person.id)}{@render personRow(s.person, relativeLabel(g, s.person))}{/each}
							</section>
						{/if}
					</Card.Content>
				</Card.Root>

				<Card.Root>
					<Card.Header>
						<Card.Title>{m.life_timeline()}</Card.Title>
						<Card.Action><Button size="sm" variant="ghost" onclick={() => { editingEvent = undefined; eventOpen = true; }}><Plus />{m.add_event()}</Button></Card.Action>
					</Card.Header>
					<Card.Content>
						<ol class="relative space-y-4 border-l pl-5">
							{#each timeline as t, i (i)}
								<li class="relative">
									<span class="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-background bg-foreground/60"></span>
									<div class="text-xs text-muted-foreground">{fmtDate(t.date) || m.date_unknown()}</div>
									<div class="flex items-center gap-1.5 font-medium">
										{#if t.event}
											<button class="text-left hover:underline" onclick={() => { editingEvent = t.event; eventOpen = true; }}>{t.label}</button>
											<Button
												size="icon-sm"
												variant="ghost"
												class="size-6 shrink-0 text-muted-foreground"
												aria-label={m.edit_event()}
												onclick={() => { editingEvent = t.event; eventOpen = true; }}
											>
												<Pencil class="size-3.5" />
											</Button>
										{:else}{t.label}{/if}
									</div>
									{#if t.sub}<div class="text-sm text-muted-foreground">{t.sub}</div>{/if}
								</li>
							{/each}
						</ol>
					</Card.Content>
				</Card.Root>

				{#if p.bio}
					<Card.Root>
						<Card.Header><Card.Title>{m.biography()}</Card.Title></Card.Header>
						<Card.Content><p class="text-sm whitespace-pre-line">{p.bio}</p></Card.Content>
					</Card.Root>
				{/if}
			</div>

			<div class="space-y-4 sm:space-y-6">
				<Card.Root>
					<Card.Header><Card.Title>{m.facts()}</Card.Title></Card.Header>
					<Card.Content>
						<dl class="space-y-3 text-sm">
							<div>
								<dt class="text-muted-foreground">{m.birth()}</dt>
								<dd>
									{#if p.birth?.date || p.birth?.placeId}
										{fmtDate(p.birth?.date) || m.date_unknown()}{p.birth?.placeId ? ` · ${placeLabel(g.places.get(p.birth.placeId))}` : ''}
									{:else}
										<span class="text-muted-foreground">{m.none_yet()}</span>
									{/if}
								</dd>
								{#if calendars(p.birth?.date)}<dd class="text-xs text-muted-foreground">{calendars(p.birth?.date)}</dd>{/if}
							</div>
							{#if p.domicile}
								<div>
									<dt class="text-muted-foreground">{m.domicile()}</dt>
									<dd>{p.domicile}</dd>
								</div>
							{/if}
							{#if p.address}
								<div>
									<dt class="text-muted-foreground">{m.home_address()}</dt>
									<dd class="whitespace-pre-line">{p.address}</dd>
								</div>
							{/if}
							{#if !p.living}
								<div>
									<dt class="text-muted-foreground">{m.death()}</dt>
									<dd>
										{#if p.death?.date || p.death?.placeId}
											{fmtDate(p.death?.date) || m.date_unknown()}{p.death?.placeId ? ` · ${placeLabel(g.places.get(p.death.placeId))}` : ''}
										{:else}
											<span class="text-muted-foreground">{m.none_yet()}</span>
										{/if}
									</dd>
									{#if calendars(p.death?.date)}<dd class="text-xs text-muted-foreground">{calendars(p.death?.date)}</dd>{/if}
								</div>
								{#if p.death?.burialPlaceId}
									{@const grave = g.places.get(p.death.burialPlaceId)}
									<div>
										<dt class="text-muted-foreground">{m.burial_place()}</dt>
										<dd class="flex flex-wrap items-center gap-2">
											<a class="hover:underline" href={`${base}/places?id=${grave?.id}`}>{placeLabel(grave)}</a>
											{#if grave?.lat !== undefined && grave?.lng !== undefined}
												<Button size="xs" variant="outline" href={directionsUrl(grave.lat, grave.lng)} target="_blank" rel="noopener"><Navigation />{m.directions()}</Button>
											{/if}
										</dd>
										{#if grave?.note}<dd class="mt-1 text-xs text-muted-foreground">{grave.note}</dd>{/if}
										{#if grave}<dd><PlacePhotos placeId={grave.id} compact /></dd>{/if}
									</div>
								{/if}
							{/if}
							{#if p.contacts?.phone || p.contacts?.email}
								{@const wa = waUrl(p.contacts.phone)}
								<div class="flex flex-wrap gap-2">
									{#if p.contacts.phone}<Button size="sm" variant="outline" href={`tel:${p.contacts.phone}`}><Phone />{p.contacts.phone}</Button>{/if}
									{#if wa}
										<Button
											size="sm"
											variant="outline"
											href={wa}
											target="_blank"
											rel="noopener"
											aria-label={m.chat_wa()}
											title={m.chat_wa()}
											class="border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
										>
											<svg viewBox="0 0 24 24" fill="currentColor" class="size-4 shrink-0" aria-hidden="true"><path d="M12.04 2a9.93 9.93 0 0 0-8.48 15.14L2 22l5-1.31A9.94 9.94 0 1 0 12.04 2Zm5.8 14.08c-.25.7-1.44 1.34-2 1.42-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07s.76-2.18 1.03-2.48c.27-.3.59-.38.79-.38h.57c.18 0 .43-.07.67.51.25.6.85 2.07.92 2.22.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.4-.25.67-.15.28.1 1.75.83 2.05.98.3.15.5.22.58.35.07.12.07.72-.18 1.42Z"/></svg>
											<span class="hidden sm:inline">{m.chat_wa()}</span>
										</Button>
									{/if}
									{#if p.contacts.email}<Button size="sm" variant="outline" href={`mailto:${p.contacts.email}`}><Mail />{p.contacts.email}</Button>{/if}
								</div>
							{/if}
							{#if p.tags?.length}
								<div class="flex flex-wrap gap-1">{#each p.tags as t (t)}<Badge variant="outline">{t}</Badge>{/each}</div>
							{/if}
						</dl>
					</Card.Content>
				</Card.Root>

				{#if points.length}
					<Card.Root class="overflow-hidden">
						<Card.Header><Card.Title>{m.places_in_life()}</Card.Title></Card.Header>
						<Card.Content><div class="h-64"><MapView {points} onselect={(id) => goto(`${base}/places?id=${id}`)} /></div></Card.Content>
					</Card.Root>
				{/if}

				<Card.Root>
					<Card.Header>
						<Card.Title>{m.photos()}</Card.Title>
						<Card.Action><PhotoUpload personIds={[p.id]} setProfileFor={p.photoMediaId ? undefined : p} /></Card.Action>
					</Card.Header>
					<Card.Content>
						{#if photos.length}
							<div class="grid grid-cols-3 gap-2">
								{#each photos as ph (ph.id)}
									<button class="overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" onclick={() => (photo = ph)}>
										<MediaImage media={ph} class="aspect-square w-full" alt={ph.caption ?? ''} />
									</button>
								{/each}
							</div>
						{:else}
							<p class="text-sm text-muted-foreground">{m.no_photos()}</p>
						{/if}
					</Card.Content>
				</Card.Root>

				{#if history.length}
					<Card.Root>
						<Card.Header><Card.Title>{m.edit_history()}</Card.Title></Card.Header>
						<Card.Content>
							<ul class="space-y-2 text-sm">
								{#each history as h (h.seq)}
									<li class="flex justify-between gap-2">
										<span class="truncate">{h.a ?? m.this_device()} <span class="text-muted-foreground">· {patchSummary(h.patch)}</span></span>
										<span class="shrink-0 text-muted-foreground">{relativeTime(Number(h.h.slice(0, 13)))}</span>
									</li>
								{/each}
							</ul>
						</Card.Content>
					</Card.Root>
				{/if}
			</div>
		</div>
	</div>

	<PersonForm bind:open={editOpen} person={p} onsubmit={save} />
	<AddRelativeDialog bind:open={relOpen} personId={p.id} kind={relKind} />
	<EventForm bind:open={eventOpen} event={editingEvent} personIds={[p.id]} />

	<AlertDialog.Root bind:open={deleteOpen}>
		<AlertDialog.Content>
			<AlertDialog.Header>
				<AlertDialog.Title>{m.delete_person_q({ name: fullName(p) })}</AlertDialog.Title>
				<AlertDialog.Description>{m.delete_person_desc()}</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel>{m.cancel()}</AlertDialog.Cancel>
				<AlertDialog.Action onclick={del}>{m.delete()}</AlertDialog.Action>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	</AlertDialog.Root>

	<Dialog.Root bind:open={mergeOpen}>
		<Dialog.Content class="sm:max-w-md">
			<Dialog.Header>
				<Dialog.Title>{m.merge_title()}</Dialog.Title>
				<Dialog.Description>{m.merge_desc({ name: fullName(p) })}</Dialog.Description>
			</Dialog.Header>
			<PersonPicker bind:value={mergeWith} exclude={[p.id]} />
			<Dialog.Footer><Button disabled={!mergeWith} onclick={merge}>{m.merge()}</Button></Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>

	<Dialog.Root open={!!photo} onOpenChange={(o) => !o && (photo = null)}>
		<Dialog.Content class="sm:max-w-3xl">
			{#if photo}
				<MediaImage media={photo} variant="full" class="max-h-[70dvh] w-full rounded-md object-contain" />
				<div class="flex flex-wrap justify-end gap-2">
					{#if current.canEdit}
						<Button variant="outline" onclick={() => photo && setProfilePhoto(photo)}>{m.set_profile_photo()}</Button>
						<Button variant="destructive" onclick={() => photo && deletePhoto(photo)}>{m.delete()}</Button>
					{/if}
				</div>
			{/if}
		</Dialog.Content>
	</Dialog.Root>

	<Dialog.Root bind:open={familyOpen}>
		<Dialog.Content class="sm:max-w-md">
			<Dialog.Header>
				<Dialog.Title>{m.edit_marriage()}</Dialog.Title>
			</Dialog.Header>
			<form onsubmit={saveFamily} class="space-y-4">
				<Field.Field>
					<Field.Label>{m.relation_type()}</Field.Label>
					<Select.Root type="single" bind:value={famKind}>
						<Select.Trigger class="w-full">
							{famKind === 'married' ? m.married() : famKind === 'partner' ? m.spouse() : m.sex_unknown()}
						</Select.Trigger>
						<Select.Content>
							<Select.Item value="married">{m.married()}</Select.Item>
							<Select.Item value="partner">{m.spouse()}</Select.Item>
							<Select.Item value="unknown">{m.sex_unknown()}</Select.Item>
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label for="fam-marriage-date">{m.marriage_date()}</Field.Label>
					<FuzzyDateInput id="fam-marriage-date" bind:value={famMarriageDate} />
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.marriage_place()}</Field.Label>
					<PlacePicker bind:value={famMarriagePlaceId} />
				</Field.Field>
				<Field.Field>
					<Field.Label for="fam-divorce-date">{m.divorce_date()}</Field.Label>
					<FuzzyDateInput id="fam-divorce-date" bind:value={famDivorceDate} />
				</Field.Field>
				<Dialog.Footer>
					<Button type="submit" disabled={savingFamily}>{m.save()}</Button>
				</Dialog.Footer>
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}
