<script lang="ts">
	import { liveQuery } from 'dexie';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import { ulid } from 'ulid';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import Plus from '@lucide/svelte/icons/plus';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Clock from '@lucide/svelte/icons/clock';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import Shield from '@lucide/svelte/icons/shield';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import LogOut from '@lucide/svelte/icons/log-out';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import HeroVisual from '#lib/components/landing/HeroVisual.svelte';
	import FeatureGrid from '#lib/components/landing/FeatureGrid.svelte';
	import { db } from '#lib/db/db.js';
	import type { Person, Tree } from '#lib/model/types.js';
	import { fullName } from '#lib/model/names.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { attachRemoteTree, createRemoteTree, discoverRemoteTrees, syncTree, type RemoteTreeInfo } from '#lib/sync/engine.js';
	import { relativeTime } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { createDemoTree } from '#lib/demo/demo.js';
	import Onboarding from '#lib/components/app/Onboarding.svelte';
	import { onboarding } from '#lib/stores/onboarding.svelte.js';

	let trees = $state<Tree[]>([]);
	let treeStats = $state<Record<string, { people: number; places: number; photos: number; homeName?: string }>>({});
	let treesLoaded = $state(false);
	$effect(() => {
		const sub = liveQuery(async () => {
			const list = await db.trees.orderBy('lastOpenedAt').reverse().toArray();
			const entries = await Promise.all(
				list.map(async (t) => {
					const [people, places, photos, homeRow] = await Promise.all([
						db.entities.where('[treeId+kind]').equals([t.id, 'person']).filter((r) => !r.deleted).count(),
						db.entities.where('[treeId+kind]').equals([t.id, 'place']).filter((r) => !r.deleted).count(),
						db.entities.where('[treeId+kind]').equals([t.id, 'media']).filter((r) => !r.deleted).count(),
						t.homePersonId ? db.entities.get([t.id, 'person', t.homePersonId]) : Promise.resolve(undefined)
					]);
					const homeName = homeRow && !homeRow.deleted ? fullName(homeRow.data as Person) : '';
					return [t.id, { people, places, photos, homeName }] as const;
				})
			);
			return { list, stats: Object.fromEntries(entries) };
		}).subscribe(({ list, stats }) => {
			trees = list;
			treeStats = stats;
			treesLoaded = true;
		});
		return () => sub.unsubscribe();
	});

	let createOpen = $state(false);
	let joinOpen = $state(false);
	let joinCode = $state('');
	let name = $state('');
	let busy = $state(false);
	let remote = $state<RemoteTreeInfo[] | null>(null);
	let loadingRemote = $state(false);

	const authError = $derived(page.url.searchParams.get('auth_error'));
	const showOnboarding = $derived(onboarding.active && treesLoaded && (!trees.length || !onboarding.fresh) && !authError);
	$effect(() => {
		if (onboarding.fresh && trees.length) onboarding.finish();
	});

	$effect(() => {
		if (page.url.searchParams.get('new')) {
			createOpen = true;
			void goto('/', { replaceState: true, reset: false });
		}
	});
	$effect(() => {
		if (!authError) return;
		const retry = { label: m.sign_in_again(), onClick: () => auth.login('/') };
		if (authError === 'drive_scope_denied') toast.error(m.auth_err_scope(), { action: retry, duration: 15000 });
		else toast.error(m.auth_err_generic({ code: authError }), { action: retry });
	});

	$effect(() => {
		if (auth.status === 'signed-in' && auth.isApproved && auth.online && remote === null && !loadingRemote) void loadRemote();
	});

	async function loadRemote() {
		loadingRemote = true;
		try {
			const list = await discoverRemoteTrees();
			for (const r of list) {
				const existing = await db.trees.get(r.folderId);
				if (!existing) {
					await attachRemoteTree(r.folderId).catch(() => undefined);
					await syncTree(r.folderId).catch(() => undefined);
				} else if (!existing.lastSyncAt) {
					await syncTree(r.folderId).catch(() => undefined);
				}
			}
			remote = list;
		} catch {
			remote = [];
		} finally {
			loadingRemote = false;
		}
	}

	const notAdded = $derived((remote ?? []).filter((r) => !trees.some((t) => t.id === r.folderId)));

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (!name.trim()) return;
		busy = true;
		const tree: Tree = { id: ulid(), name: name.trim(), role: 'local', createdAt: Date.now(), lastOpenedAt: Date.now() };
		try {
			if (auth.status === 'signed-in') {
				const created = await createRemoteTree(tree, auth.user?.email);
				await goto(`/t/${created.id}`);
			} else {
				await db.trees.put(tree);
				await goto(`/t/${tree.id}`);
			}
			createOpen = false;
		} catch (err) {
			toast.error(m.create_tree_failed());
			console.error(err);
		} finally {
			busy = false;
		}
	}

	async function attach(folderId: string) {
		busy = true;
		try {
			const t = await attachRemoteTree(folderId);
			await goto(`/t/${t.id}`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			toast.error(msg === 'not_a_tree' ? m.not_a_tree() : m.open_tree_failed());
		} finally {
			busy = false;
		}
	}

	let demoBusy = $state(false);
	const hasDemo = $derived(trees.some((t) => t.demo));
	async function openDemo() {
		demoBusy = true;
		try {
			const t = await createDemoTree(m.demo_tree_name());
			await goto(`/t/${t.id}`);
		} catch (err) {
			toast.error(m.demo_failed());
			console.error(err);
		} finally {
			demoBusy = false;
		}
	}

	async function joinByCode(e: SubmitEvent) {
		e.preventDefault();
		if (!joinCode.trim() || busy) return;
		busy = true;
		try {
			const res = await fetch('/api/trees/join', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ code: joinCode.trim() })
			});
			if (!res.ok) {
				toast.error(m.invite_invalid());
				return;
			}
			const data = (await res.json()) as { tree: { id: string } };
			await attachRemoteTree(data.tree.id);
			await syncTree(data.tree.id).catch(() => undefined);
			joinOpen = false;
			joinCode = '';
			await goto(`/t/${data.tree.id}`);
		} catch {
			toast.error(m.load_failed());
		} finally {
			busy = false;
		}
	}

	let checkingStatus = $state(false);
	async function checkApproval() {
		checkingStatus = true;
		try {
			await auth.getAccessToken(true);
		} catch {
			toast.error(m.load_failed());
		} finally {
			checkingStatus = false;
		}
	}

	const roleLabel = (r: Tree['role']) => ({ owner: m.role_owner(), writer: m.role_writer(), reader: m.role_reader(), local: m.role_local() })[r];
</script>

{#if showOnboarding}<Onboarding />{/if}

<AppHeader />

<main class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	{#if auth.status === 'loading'}
		<div class="grid place-items-center py-24"><Spinner class="size-6" /></div>
	{:else if auth.status === 'signed-in' && (auth.isPending || auth.isBlocked)}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon">
					{#if auth.isPending}<Clock />{:else}<ShieldAlert />{/if}
				</Empty.Media>
				<Empty.Title>{auth.isPending ? m.account_pending_title() : m.account_blocked_title()}</Empty.Title>
				<Empty.Description>
					{auth.isPending
						? m.account_pending_desc({ email: auth.user?.phone ?? auth.user?.email ?? '' })
						: m.account_blocked_desc({ email: auth.user?.phone ?? auth.user?.email ?? '' })}
				</Empty.Description>
			</Empty.Header>
			<Empty.Content class="flex-row flex-wrap justify-center">
				{#if auth.isPending}
					<Button onclick={checkApproval} disabled={checkingStatus}>
						<RefreshCw class={checkingStatus ? 'animate-spin' : ''} />{m.check_status()}
					</Button>
				{/if}
				<Button variant="outline" onclick={() => auth.logout()}><LogOut />{m.logout()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else if auth.status === 'signed-out' && !trees.length}
		<section class="grid grid-cols-1 gap-8 py-2 sm:py-6 md:grid-cols-[1fr_1.05fr] md:items-center md:gap-10">
			<div class="space-y-5">
				<h1 class="text-[2rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl md:text-5xl">{m.hero_title()}</h1>
				<p class="text-lg text-muted-foreground text-pretty">{m.hero_body()}</p>
				<div class="space-y-3">
					<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
						{#if auth.config.authConfigured}
							<Button size="lg" onclick={() => auth.login('/')}>{m.login_google()}</Button>
						{/if}
						{#if auth.config.waAuthConfigured}
							<Button size="lg" variant="outline" onclick={() => (auth.waDialogOpen = true)}>
								<MessageCircle />{m.login_wa()}
							</Button>
						{/if}
						<Button size="lg" variant={auth.config.authConfigured ? 'secondary' : 'default'} disabled={demoBusy} onclick={openDemo}>
							{#if demoBusy}<Spinner />{m.demo_loading()}{:else}<Sparkles />{m.try_demo()}{/if}
						</Button>
					</div>
					<Button variant="link" class="h-auto p-0 text-muted-foreground" onclick={() => (createOpen = true)}>{m.try_without_login()}</Button>
				</div>
			</div>
			<HeroVisual />
		</section>
		<div class="py-8 sm:py-12"><FeatureGrid /></div>
	{:else}
		<div class="mb-6 flex flex-wrap items-end justify-between gap-3">
			<div>
				<h1 class="text-2xl font-semibold tracking-tight">{m.my_trees()}</h1>
				<p class="text-sm text-muted-foreground">{auth.user ? m.signed_in_as({ email: auth.user.email }) : m.local_mode_note()}</p>
			</div>
			<div class="flex flex-wrap gap-2">
				{#if auth.isSuperadmin}
					<Button variant="outline" href="/admin"><Shield />{m.admin_panel()}</Button>
				{/if}
				{#if auth.status === 'signed-in' && auth.isApproved}
					<Button variant="outline" onclick={() => (joinOpen = true)}><KeyRound />{m.join_by_code()}</Button>
				{/if}
				<Button onclick={() => (createOpen = true)}><Plus />{m.new_tree()}</Button>
			</div>
		</div>

		{#if trees.length}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each trees as t (t.id)}
					{@const ts = treeStats[t.id]}
					<a href={`/t/${t.id}`} class="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
						<Card.Root class="h-full transition-colors hover:bg-muted/40">
							<Card.Header>
								<Card.Title class="flex items-center justify-between gap-2">
									<span class="flex min-w-0 items-center gap-2"><TreeDeciduous class="size-4 shrink-0 text-muted-foreground" /><span class="truncate">{t.name}</span></span>
									{#if t.demo}<Badge variant="secondary" class="shrink-0">{m.demo_badge()}</Badge>{/if}
								</Card.Title>
								<Card.Description class="space-y-0.5">
									{#if ts}
										<div>{m.tree_stats_summary({ people: ts.people, places: ts.places, photos: ts.photos })}</div>
										{#if ts.homeName}
											<div class="truncate text-xs">{m.home_person_label({ name: ts.homeName })}</div>
										{/if}
									{:else}
										{roleLabel(t.role)}
									{/if}
								</Card.Description>
							</Card.Header>
							<Card.Footer class="flex items-center justify-between gap-2 text-xs text-muted-foreground">
								<span class="truncate">{t.role === 'local' ? m.only_on_device() : m.last_synced({ when: relativeTime(t.lastSyncAt) })}</span>
								{#if t.ownerEmail && t.role !== 'owner'}<span class="truncate">{t.ownerEmail}</span>{:else if t.role !== 'local'}<span>{roleLabel(t.role)}</span>{/if}
							</Card.Footer>
						</Card.Root>
					</a>
				{/each}
			</div>
		{:else}
			<Empty.Root class="border">
				<Empty.Header>
					<Empty.Media variant="icon"><TreeDeciduous /></Empty.Media>
					<Empty.Title>{m.no_trees()}</Empty.Title>
					<Empty.Description>{m.no_trees_desc()}</Empty.Description>
				</Empty.Header>
				<Empty.Content class="flex-row flex-wrap justify-center">
					<Button onclick={() => (createOpen = true)}><Plus />{m.new_tree()}</Button>
					<Button variant="outline" disabled={demoBusy} onclick={openDemo}><Sparkles />{m.try_demo()}</Button>
				</Empty.Content>
			</Empty.Root>
		{/if}

		{#if trees.length && !hasDemo}
			<p class="mt-6 text-sm text-muted-foreground">
				{m.demo_hint()}
				<Button variant="link" class="h-auto p-0 align-baseline" disabled={demoBusy} onclick={openDemo}>{m.try_demo()}</Button>
			</p>
		{/if}

		{#if notAdded.length}
			<section class="mt-8 space-y-3">
				<h2 class="text-sm font-medium text-muted-foreground">{m.found_in_drive()}</h2>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
					{#each notAdded as r (r.folderId)}
						<div class="flex items-center justify-between gap-3 rounded-lg border p-3">
							<div class="min-w-0">
								<p class="truncate font-medium">{r.name}</p>
								<p class="truncate text-xs text-muted-foreground">{r.shared ? m.shared_by({ email: r.owner ?? '' }) : m.yours()}</p>
							</div>
							<Button size="sm" variant="outline" disabled={busy} onclick={() => attach(r.folderId)}>{m.open()}</Button>
						</div>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</main>

<footer class="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t px-4 py-6 text-xs text-muted-foreground sm:px-6">
	<span class="inline-flex flex-wrap items-center gap-1.5">
		<TreeDeciduous class="size-3.5 shrink-0" />
		<strong class="font-medium text-foreground">Sedulur</strong>
		<span>·</span>
		<span>
			{m.footer_modified_from()}
			<a href="https://github.com/Solusi-Koding/sedulur" target="_blank" rel="noopener" class="underline underline-offset-2 hover:text-foreground">Solusi-Koding/sedulur</a>
			(AGPL-3.0)
		</span>
	</span>
	<nav class="flex flex-wrap items-center gap-4">
		<a href="/privacy" class="hover:text-foreground">{m.privacy()}</a>
		<a href="/terms" class="hover:text-foreground">{m.terms()}</a>
		<a href="/settings" class="hover:text-foreground">{m.settings()}</a>
		<a href="https://github.com/mknNugroho/sedulur" target="_blank" rel="noopener" class="inline-flex items-center gap-1 hover:text-foreground">
			<svg viewBox="0 0 24 24" class="size-3.5 fill-current" aria-hidden="true">
				<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>
			</svg>
			{m.footer_source_code()}
		</a>
	</nav>
</footer>

<Dialog.Root bind:open={createOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.new_tree()}</Dialog.Title>
			<Dialog.Description>{auth.status === 'signed-in' ? m.new_tree_drive_desc() : m.new_tree_local_desc()}</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={create} class="space-y-4">
			<Field.Field>
				<Field.Label for="tree-name">{m.tree_name()}</Field.Label>
				<Input id="tree-name" bind:value={name} placeholder={m.tree_name_ph()} required autocapitalize="words" autocomplete="off" enterkeyhint="done" />
			</Field.Field>
			<Dialog.Footer>
				<Button type="submit" disabled={busy || !name.trim()}>{busy ? m.creating() : m.create()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={joinOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.join_by_code()}</Dialog.Title>
			<Dialog.Description>{m.join_by_code_desc()}</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={joinByCode} class="space-y-4">
			<Field.Field>
				<Field.Label for="join-code">{m.invite_code_title()}</Field.Label>
				<Input
					id="join-code"
					bind:value={joinCode}
					placeholder={m.invite_code_ph()}
					autocapitalize="characters"
					autocomplete="off"
					spellcheck="false"
					required
				/>
			</Field.Field>
			<Dialog.Footer>
				<Button type="submit" disabled={busy || !joinCode.trim()}>
					{#if busy}<Spinner />{/if}{m.join()}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
