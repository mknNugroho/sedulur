<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import Inbox from '@lucide/svelte/icons/inbox';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { liveQuery } from 'dexie';
	import { toast } from 'svelte-sonner';
	import { current } from '#lib/stores/tree.svelte.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { listSuggestions, reviewSuggestion, type Suggestion } from '#lib/sync/engine.js';
	import { db, type Op, type SuggestionOutboxRow } from '#lib/db/db.js';
	import { fullName } from '#lib/model/names.js';
	import { formatFuzzyDate } from '#lib/model/fuzzy-date.js';
	import { relativeTime, placeLabel } from '#lib/format.js';
	import { loc } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';

	let items = $state<Suggestion[] | null>(null);
	let loading = $state(false);
	let reasons = $state<Record<string, string>>({});
	let outbox = $state<SuggestionOutboxRow[]>([]);

	$effect(() => {
		const id = current.id;
		if (!id) return;
		const sub = liveQuery(() => db.suggestionOutbox.where('treeId').equals(id).toArray()).subscribe((r) => (outbox = r));
		return () => sub.unsubscribe();
	});

	async function load() {
		if (!current.tree || !auth.online) return;
		loading = true;
		try {
			items = await listSuggestions(current.tree);
		} catch {
			toast.error(m.load_failed());
			items = [];
		} finally {
			loading = false;
		}
	}
	$effect(() => {
		if (current.tree && items === null && auth.status === 'signed-in') void load();
	});

	const visible = $derived((items ?? []).filter((s) => (current.isReader ? s.author === auth.user?.email : true)));

	function entityName(op: Op): string {
		const g = current.graph;
		if (op.k === 'person') return fullName(g.persons.get(op.e)) || String(op.p.givenName ?? m.new_person());
		if (op.k === 'place') return g.places.get(op.e)?.name ?? String(op.p.name ?? '');
		if (op.k === 'family') return m.family();
		if (op.k === 'event') return g.events.get(op.e)?.title ?? String(op.p.title ?? '');
		return op.k;
	}

	function show(field: string, v: unknown): string {
		if (v === null || v === undefined) return '—';
		if (field.startsWith('children:') || field.startsWith('partnerIds:')) return fullName(current.graph.persons.get(field.split(':')[1])) || m.new_person();
		if (typeof v === 'object' && v && 'date' in (v as object)) {
			const o = v as { date?: object; placeId?: string };
			return [formatFuzzyDate(o.date as never, loc()), placeLabel(o.placeId ? current.graph.places.get(o.placeId) : undefined)].filter(Boolean).join(' · ');
		}
		if (typeof v === 'object') return JSON.stringify(v);
		return String(v);
	}

	function before(op: Op, field: string): unknown {
		const g = current.graph;
		const map = { person: g.persons, place: g.places, family: g.families, event: g.events, media: g.media, note: g.notes }[op.k] as Map<string, Record<string, unknown>>;
		const e = map.get(op.e);
		if (!e) return null;
		if (field.includes(':')) {
			const [f, id] = field.split(':');
			const arr = e[f] as unknown[];
			return arr?.some((x) => x === id || (x as { personId?: string }).personId === id) ? true : null;
		}
		return e[field] ?? null;
	}

	async function decide(s: Suggestion, decision: 'approved' | 'rejected') {
		if (!current.tree || !auth.user) return;
		await reviewSuggestion(current.tree, s, decision, auth.user.email, reasons[s.id]);
		toast.success(decision === 'approved' ? m.suggestion_approved() : m.suggestion_rejected());
		await load();
	}

	const statusLabel = { pending: m.st_pending(), approved: m.st_approved(), rejected: m.st_rejected() };
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<div class="flex items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">{m.nav_suggestions()}</h1>
			<p class="text-sm text-muted-foreground">{current.isReader ? m.suggestions_reader_desc() : m.suggestions_editor_desc()}</p>
		</div>
		<Button variant="outline" size="sm" onclick={load} disabled={loading}><RefreshCw class={loading ? 'animate-spin' : ''} />{m.refresh()}</Button>
	</div>

	{#if outbox.length}
		<p class="rounded-lg border border-dashed p-3 text-sm">{m.suggestions_unsent({ n: outbox.length })}</p>
	{/if}

	{#if items === null || loading}
		<div class="grid place-items-center py-16"><Spinner /></div>
	{:else if !visible.length}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><Inbox /></Empty.Media>
				<Empty.Title>{m.no_suggestions()}</Empty.Title>
			</Empty.Header>
		</Empty.Root>
	{:else}
		{#each visible as s (s.id)}
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex flex-wrap items-center gap-2 text-base">
						{s.authorName ?? s.author}
						<Badge variant={s.status === 'pending' ? 'default' : 'secondary'}>{statusLabel[s.status]}</Badge>
					</Card.Title>
					<Card.Description>{relativeTime(s.createdAt)}{s.message ? ` · “${s.message}”` : ''}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-3">
					{#each s.ops as op (op.id)}
						<div class="rounded-md bg-muted/50 p-3 text-sm">
							<p class="mb-1 font-medium">{entityName(op)}</p>
							<ul class="space-y-0.5">
								{#each Object.entries(op.p) as [field, value] (field)}
									<li class="grid grid-cols-[8rem_1fr] gap-2">
										<span class="truncate text-muted-foreground">{field.split(':')[0]}</span>
										<span class="min-w-0 break-words">
											{#if field === '_deleted'}<span class="text-destructive">{m.will_be_deleted()}</span>
											{:else}<span class="text-muted-foreground line-through">{show(field, before(op, field))}</span> → <span>{show(field, value)}</span>{/if}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/each}
					{#if s.reason}<p class="text-sm"><span class="text-muted-foreground">{m.reason()}:</span> {s.reason}</p>{/if}
				</Card.Content>
				{#if s.status === 'pending' && current.canEdit}
					<Card.Footer class="flex-wrap gap-2">
						<Input class="min-w-48 flex-1" placeholder={m.reason_optional()} bind:value={reasons[s.id]} />
						<Button variant="outline" onclick={() => decide(s, 'rejected')}>{m.reject()}</Button>
						<Button onclick={() => decide(s, 'approved')}>{m.approve()}</Button>
					</Card.Footer>
				{/if}
			</Card.Root>
		{/each}
	{/if}
</div>
