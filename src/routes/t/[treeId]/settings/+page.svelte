<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Download from '@lucide/svelte/icons/download';
	import Upload from '@lucide/svelte/icons/upload';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import CloudUpload from '@lucide/svelte/icons/cloud-upload';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Share2 from '@lucide/svelte/icons/share-2';
	import Copy from '@lucide/svelte/icons/copy';
	import { goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import { current } from '#lib/stores/tree.svelte.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { sync } from '#lib/sync/manager.svelte.js';
	import { db } from '#lib/db/db.js';
	import { commit, exportRows, type Change } from '#lib/db/ops.js';
	import { upsert } from '#lib/db/plan.js';
	import { forgetLocalTree, fullResyncTree, listMembers, removeMember, shareTree, updateManifest, uploadLocalTree } from '#lib/sync/engine.js';
	import type { Permission } from '#lib/drive/drive.js';
	import { exportGedcom, importGedcom } from '#lib/gedcom/gedcom.js';
	import { CSV_TEMPLATE, importCsv } from '#lib/gedcom/csv.js';
	import type { TreeData } from '#lib/model/graph.js';
	import { relativeTime } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	type InviteCode = {
		code: string;
		role: 'writer' | 'reader';
		maxUses?: number;
		usedCount: number;
		expiresAt?: number;
		revokedAt?: number;
		createdAt: number;
	};

	type PublicShare = {
		token: string;
		hasCode: boolean;
		accessCode?: string;
		hidePrivate: boolean;
		hideLiving: boolean;
		allowSuggestions: boolean;
		expiresAt?: number;
		viewCount: number;
		revokedAt?: number;
		createdAt: number;
	};

	const tree = $derived(current.tree);
	let name = $state('');
	$effect(() => {
		name = current.tree?.name ?? '';
	});

	let members = $state<Permission[] | null>(null);
	let inviteEmail = $state('');
	let inviteRole = $state<'writer' | 'reader'>('reader');
	let inviting = $state(false);
	let forgetOpen = $state(false);
	let includePrivate = $state(false);
	let pending = $state<(TreeData & { warnings: string[]; source: string }) | null>(null);
	let importing = $state(false);
	let fileInput = $state<HTMLInputElement>()!;

	let inviteCodes = $state<InviteCode[] | null>(null);
	let inviteCodeRole = $state<'writer' | 'reader'>('reader');
	let inviteCodeExpiry = $state('168');
	let creatingInvite = $state(false);

	let publicShares = $state<PublicShare[] | null>(null);
	let shareCode = $state('');
	let shareHidePrivate = $state(true);
	let shareHideLiving = $state(true);
	let shareAllowSuggestions = $state(true);
	let shareExpiry = $state('168');
	let creatingShare = $state(false);

	let now = $state(Date.now());
	$effect(() => {
		const hasActiveExpiry =
			(inviteCodes?.some((i) => !i.revokedAt && i.expiresAt && i.expiresAt > now) ?? false) ||
			(publicShares?.some((s) => !s.revokedAt && s.expiresAt && s.expiresAt > now) ?? false);
		if (!hasActiveExpiry) return;
		const id = setInterval(() => {
			now = Date.now();
		}, 1000);
		return () => clearInterval(id);
	});

	function formatHms(ms: number): string {
		const totalSec = Math.max(0, Math.floor(ms / 1000));
		const h = Math.floor(totalSec / 3600);
		const min = Math.floor((totalSec % 3600) / 60);
		const sec = totalSec % 60;
		return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
	}

	function normalizePhoneClient(raw: string): string | null {
		let digits = raw.replace(/[^\d]/g, '');
		if (!digits) return null;
		if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
		else if (digits.startsWith('8')) digits = `62${digits}`;
		if (digits.length < 10 || digits.length > 15) return null;
		return digits;
	}

	const parsedInvite = $derived.by(() => {
		const raw = inviteEmail.trim();
		if (!raw) return null;
		if (raw.includes('@')) {
			const lower = raw.toLowerCase();
			return { kind: 'email' as const, value: lower, valid: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower) };
		}
		if (/[a-zA-Z]/.test(raw)) return { kind: 'invalid' as const, value: raw, valid: false };
		const phone = normalizePhoneClient(raw);
		return phone ? { kind: 'wa' as const, value: phone, valid: true } : { kind: 'invalid' as const, value: raw, valid: false };
	});

	$effect(() => {
		if (tree && tree.role === 'owner' && members === null && auth.online) void loadMembers();
	});
	$effect(() => {
		if (tree && tree.role === 'owner' && inviteCodes === null && auth.online) void loadInvitesAndShares();
	});

	async function loadInvitesAndShares() {
		if (!tree) return;
		const [invRes, shRes] = await Promise.all([
			fetch(`/api/trees/${tree.id}/invites`).catch(() => null),
			fetch(`/api/trees/${tree.id}/shares`).catch(() => null)
		]);
		inviteCodes = invRes?.ok ? ((await invRes.json()) as { invites: InviteCode[] }).invites : [];
		publicShares = shRes?.ok ? ((await shRes.json()) as { shares: PublicShare[] }).shares : [];
	}

	async function createInviteCode() {
		if (!tree || creatingInvite) return;
		creatingInvite = true;
		try {
			const hours = Number(inviteCodeExpiry) || undefined;
			const res = await fetch(`/api/trees/${tree.id}/invites`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ role: inviteCodeRole, expiresInHours: hours })
			});
			if (!res.ok) throw new Error(`${res.status}`);
			await loadInvitesAndShares();
		} catch {
			toast.error(m.load_failed());
		} finally {
			creatingInvite = false;
		}
	}

	async function revokeInviteCode(code: string) {
		if (!tree) return;
		await fetch(`/api/trees/${tree.id}/invites`, {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ code })
		});
		await loadInvitesAndShares();
	}

	async function createPublicShare(e: SubmitEvent) {
		e.preventDefault();
		if (!tree || creatingShare) return;
		creatingShare = true;
		try {
			const hours = Number(shareExpiry) || undefined;
			const res = await fetch(`/api/trees/${tree.id}/shares`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					accessCode: shareCode.trim() || undefined,
					hidePrivate: shareHidePrivate,
					hideLiving: shareHideLiving,
					allowSuggestions: shareAllowSuggestions,
					expiresInHours: hours
				})
			});
			if (!res.ok) throw new Error(`${res.status}`);
			shareCode = '';
			await loadInvitesAndShares();
		} catch {
			toast.error(m.load_failed());
		} finally {
			creatingShare = false;
		}
	}

	async function revokePublicShare(token: string) {
		if (!tree) return;
		await fetch(`/api/trees/${tree.id}/shares`, {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token })
		});
		await loadInvitesAndShares();
	}

	async function copyText(text: string) {
		await navigator.clipboard?.writeText(text).catch(() => undefined);
		toast.success(m.copied());
	}

	const expiryOptions = [
		{ value: '24', label: () => m.expiry_24h() },
		{ value: '168', label: () => m.expiry_7d() },
		{ value: '720', label: () => m.expiry_30d() },
		{ value: '0', label: () => m.expiry_never() }
	];

	async function loadMembers() {
		try {
			members = tree ? await listMembers(tree) : [];
		} catch {
			members = [];
		}
	}

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		if (!tree || !name.trim()) return;
		await db.trees.update(tree.id, { name: name.trim() });
		try {
			await updateManifest(tree, { name: name.trim() });
		} catch {
			toast.warning(m.rename_offline());
			return;
		}
		toast.success(m.saved());
	}

	async function invite(e: SubmitEvent) {
		e.preventDefault();
		if (!tree || !parsedInvite?.valid) {
			toast.error(m.invite_invalid_input());
			return;
		}
		inviting = true;
		try {
			await shareTree(tree, parsedInvite.value, inviteRole, m.invite_message({ name: tree.name, url: location.origin }));
			toast.success(m.invited({ email: parsedInvite.kind === 'wa' ? `+${parsedInvite.value}` : parsedInvite.value }));
			inviteEmail = '';
			await loadMembers();
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			toast.error(msg.includes('cannot_modify_owner') ? m.invite_cannot_owner() : m.invite_failed());
			console.error(err);
		} finally {
			inviting = false;
		}
	}

	async function kick(p: Permission) {
		if (!tree) return;
		await removeMember(tree, p);
		await loadMembers();
	}

	function download(content: string | Blob, filename: string, type: string) {
		const blob = content instanceof Blob ? content : new Blob([content], { type });
		const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}

	const slug = $derived((tree?.name ?? 'silsilah').toLowerCase().replace(/[^a-z0-9]+/g, '-'));

	async function exportJson() {
		if (!tree) return;
		const rows = await exportRows(tree.id);
		download(JSON.stringify({ format: 'sedulur-export', tree: { id: tree.id, name: tree.name }, exportedAt: new Date().toISOString(), rows }, null, 2), `${slug}.json`, 'application/json');
	}

	async function pickFile() {
		const f = fileInput.files?.[0];
		fileInput.value = '';
		if (!f) return;
		const text = await f.text();
		try {
			const data = f.name.toLowerCase().endsWith('.csv') ? importCsv(text) : importGedcom(text);
			pending = { ...data, source: f.name };
		} catch {
			toast.error(m.import_failed());
		}
	}

	async function runImport() {
		if (!pending || !tree) return;
		importing = true;
		try {
			const changes: Change[] = [
				...[...pending.places.values()].map((x) => upsert('place', undefined, x)),
				...[...pending.persons.values()].map((x) => upsert('person', undefined, x)),
				...[...pending.families.values()].map((x) => upsert('family', undefined, x)),
				...[...pending.events.values()].map((x) => upsert('event', undefined, x))
			];
			for (let i = 0; i < changes.length; i += 400) await commit(tree.id, changes.slice(i, i + 400));
			toast.success(m.imported({ n: pending.persons.size }));
			pending = null;
			sync.schedule(500);
			await goto(`/t/${tree.id}/people`);
		} finally {
			importing = false;
		}
	}

	async function moveToDrive() {
		if (!tree) return;
		try {
			await uploadLocalTree(tree, auth.user?.email);
			toast.success(m.moved_to_drive());
			void sync.syncNow();
		} catch {
			toast.error(m.create_tree_failed());
		}
	}

	async function forget() {
		if (!tree) return;
		const id = tree.id;
		current.close();
		await forgetLocalTree(id);
		await goto('/');
	}

	let resyncing = $state(false);
	async function handleFullResync() {
		if (!tree || resyncing) return;
		resyncing = true;
		try {
			await fullResyncTree(tree.id);
			toast.success(m.full_resync_done());
		} catch {
			toast.error(m.sync_error());
		} finally {
			resyncing = false;
		}
	}

	const roleLabel = (r: string) => ({ owner: m.role_owner(), writer: m.role_writer(), reader: m.role_reader(), commenter: m.role_reader(), local: m.role_local() })[r] ?? r;
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<h1 class="text-2xl font-semibold tracking-tight">{m.nav_tree_settings()}</h1>

	{#if tree}
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.general()}</Card.Title>
				<Card.Description>{m.your_role()}: {roleLabel(tree.role)}{tree.ownerEmail ? ` · ${m.owner()}: ${tree.ownerEmail}` : ''}</Card.Description>
			</Card.Header>
			<Card.Content class="space-y-4">
				<form onsubmit={rename} class="flex gap-2">
					<Input bind:value={name} disabled={tree.role === 'reader'} aria-label={m.tree_name()} autocapitalize="words" autocomplete="off" />
					<Button type="submit" variant="outline" disabled={tree.role === 'reader' || name.trim() === tree.name}>{m.save()}</Button>
				</form>
				{#if tree.driveFolderId}
					<Button variant="link" class="px-0" href={`https://drive.google.com/drive/folders/${tree.driveFolderId}`} target="_blank" rel="noopener"><ExternalLink />{m.open_in_drive()}</Button>
				{:else if tree.role === 'local' && auth.status === 'signed-in'}
					<div class="rounded-lg border border-dashed p-3 text-sm">
						<p class="mb-2">{m.local_tree_note()}</p>
						<Button size="sm" onclick={moveToDrive}><CloudUpload />{m.move_to_drive()}</Button>
					</div>
				{:else if tree.role !== 'local'}
					<div class="flex flex-wrap gap-2">
						<Button size="sm" variant="outline" onclick={() => sync.syncNow()}>{m.sync_now()}</Button>
						<Button size="sm" variant="outline" disabled={resyncing} onclick={handleFullResync}>{m.full_resync()}</Button>
					</div>
				{:else}
					<p class="text-sm text-muted-foreground">{m.local_tree_login()}</p>
				{/if}
			</Card.Content>
		</Card.Root>

		{#if tree.role === 'owner' && tree.role !== 'local'}
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.members()}</Card.Title>
					<Card.Description>{m.members_desc()}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-4">
					<form onsubmit={invite} class="space-y-2">
						<div class="flex flex-wrap gap-2">
							<Input
								type="text"
								inputmode="text"
								autocapitalize="none"
								autocomplete="off"
								spellcheck="false"
								enterkeyhint="send"
								required
								bind:value={inviteEmail}
								placeholder={m.invite_identifier_ph()}
								class="min-w-48 flex-1"
							/>
							<Select.Root type="single" bind:value={inviteRole}>
								<Select.Trigger class="w-36">{inviteRole === 'writer' ? m.role_writer() : m.role_reader()}</Select.Trigger>
								<Select.Content>
									<Select.Item value="reader">{m.role_reader()}</Select.Item>
									<Select.Item value="writer">{m.role_writer()}</Select.Item>
								</Select.Content>
							</Select.Root>
							<Button type="submit" disabled={inviting || !parsedInvite?.valid}><UserPlus />{m.invite()}</Button>
						</div>
						{#if parsedInvite}
							{#if parsedInvite.kind === 'email' && parsedInvite.valid}
								<p class="text-xs text-emerald-600 dark:text-emerald-400">{m.invite_detected_email({ value: parsedInvite.value })}</p>
							{:else if parsedInvite.kind === 'wa'}
								<p class="text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">{m.invite_detected_wa({ value: parsedInvite.value })}</p>
							{:else if inviteEmail.trim().length >= 3}
								<p class="text-xs text-destructive">{m.invite_invalid_input()}</p>
							{/if}
						{/if}
					</form>
					<div class="space-y-1 text-xs text-muted-foreground">
						<p>{m.invite_wa_hint()}</p>
						<p>{m.role_help()}</p>
					</div>
					<Item.Group class="gap-1">
						{#each members ?? [] as p (p.id)}
							{@const isWa = p.emailAddress?.startsWith('wa:')}
							<Item.Root size="sm" variant="outline">
								<Item.Content>
									<Item.Title>{p.displayName ?? p.emailAddress ?? p.type}</Item.Title>
									<Item.Description>{isWa ? `+${p.emailAddress?.slice(3)}` : p.emailAddress}</Item.Description>
								</Item.Content>
								<Item.Actions>
									{#if isWa}<Badge variant="outline">WhatsApp</Badge>{/if}
									<Badge variant="secondary">{roleLabel(p.role)}</Badge>
									{#if p.role !== 'owner'}<Button size="sm" variant="ghost" onclick={() => kick(p)}>{m.remove()}</Button>{/if}
								</Item.Actions>
							</Item.Root>
						{/each}
					</Item.Group>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2"><KeyRound class="size-4" />{m.invite_code_title()}</Card.Title>
					<Card.Description>{m.invite_code_desc()}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-4">
					<div class="flex flex-wrap gap-2">
						<Select.Root type="single" bind:value={inviteCodeRole}>
							<Select.Trigger class="w-36">{inviteCodeRole === 'writer' ? m.role_writer() : m.role_reader()}</Select.Trigger>
							<Select.Content>
								<Select.Item value="reader">{m.role_reader()}</Select.Item>
								<Select.Item value="writer">{m.role_writer()}</Select.Item>
							</Select.Content>
						</Select.Root>
						<Select.Root type="single" bind:value={inviteCodeExpiry}>
							<Select.Trigger class="w-36">{expiryOptions.find((o) => o.value === inviteCodeExpiry)?.label()}</Select.Trigger>
							<Select.Content>
								{#each expiryOptions as o (o.value)}
									<Select.Item value={o.value}>{o.label()}</Select.Item>
								{/each}
							</Select.Content>
						</Select.Root>
						<Button onclick={createInviteCode} disabled={creatingInvite}>{m.create_invite_code()}</Button>
					</div>
					{#if inviteCodes?.length}
						<Item.Group class="gap-1.5">
							{#each inviteCodes as inv (inv.code)}
								{@const expired = !!inv.expiresAt && inv.expiresAt <= now}
								<Item.Root size="sm" variant="outline">
									<Item.Content>
										<Item.Title class="font-mono tracking-wider">{inv.code}</Item.Title>
										<Item.Description>
											{roleLabel(inv.role)}
											{#if inv.expiresAt && !inv.revokedAt && !expired} · <span class="tabular-nums">{m.expires_in({ time: formatHms(inv.expiresAt - now) })}</span>{/if}
										</Item.Description>
									</Item.Content>
									<Item.Actions>
										{#if inv.revokedAt}
											<Badge variant="outline">{m.revoked_badge()}</Badge>
										{:else if expired}
											<Badge variant="outline">{m.expired_badge()}</Badge>
										{:else}
											<Button size="sm" variant="ghost" onclick={() => copyText(inv.code)}>
												<Copy class="size-3.5" />{m.copy_code()}
											</Button>
											<Button size="sm" variant="ghost" onclick={() => revokeInviteCode(inv.code)}>{m.revoke()}</Button>
										{/if}
									</Item.Actions>
								</Item.Root>
							{/each}
						</Item.Group>
					{/if}
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2"><Share2 class="size-4" />{m.public_share_title()}</Card.Title>
					<Card.Description>{m.public_share_desc()}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-4">
					<form onsubmit={createPublicShare} class="space-y-3">
						<div class="flex flex-wrap gap-2">
							<Input
								class="min-w-44 flex-1"
								placeholder={`${m.access_code_opt()} (${m.access_code_ph()})`}
								bind:value={shareCode}
							/>
							<Select.Root type="single" bind:value={shareExpiry}>
								<Select.Trigger class="w-36">{expiryOptions.find((o) => o.value === shareExpiry)?.label()}</Select.Trigger>
								<Select.Content>
									{#each expiryOptions as o (o.value)}
										<Select.Item value={o.value}>{o.label()}</Select.Item>
									{/each}
								</Select.Content>
							</Select.Root>
							<Button type="submit" disabled={creatingShare}>{m.create_public_share()}</Button>
						</div>
						<Field.Field orientation="horizontal">
							<Switch id="share-hide-private" bind:checked={shareHidePrivate} />
							<Field.Label for="share-hide-private">{m.hide_private_people()}</Field.Label>
						</Field.Field>
						<Field.Field orientation="horizontal">
							<Switch id="share-hide-living" bind:checked={shareHideLiving} />
							<Field.Label for="share-hide-living">{m.hide_living_details()}</Field.Label>
						</Field.Field>
						<Field.Field orientation="horizontal">
							<Switch id="share-allow-suggestions" bind:checked={shareAllowSuggestions} />
							<Field.Label for="share-allow-suggestions">{m.allow_guest_suggestions()}</Field.Label>
						</Field.Field>
					</form>
					{#if publicShares?.length}
						<Item.Group class="gap-1.5">
							{#each publicShares as sh (sh.token)}
								{@const expired = !!sh.expiresAt && sh.expiresAt <= now}
								<Item.Root size="sm" variant="outline">
									<Item.Content>
										<Item.Title class="truncate font-mono text-xs">/s/{sh.token}</Item.Title>
										<Item.Description>
											{m.views_count({ n: sh.viewCount })}
											{#if sh.accessCode} · {m.otp_code()}: {sh.accessCode}{/if}
											{#if sh.expiresAt && !sh.revokedAt && !expired} · <span class="tabular-nums">{m.expires_in({ time: formatHms(sh.expiresAt - now) })}</span>{/if}
										</Item.Description>
									</Item.Content>
									<Item.Actions>
										{#if sh.revokedAt}
											<Badge variant="outline">{m.revoked_badge()}</Badge>
										{:else if expired}
											<Badge variant="outline">{m.expired_badge()}</Badge>
										{:else}
											<Button size="sm" variant="ghost" onclick={() => copyText(`${location.origin}/s/${sh.token}`)}>
												<Copy class="size-3.5" />{m.copy_link()}
											</Button>
											<Button size="sm" variant="ghost" onclick={() => revokePublicShare(sh.token)}>{m.revoke()}</Button>
										{/if}
									</Item.Actions>
								</Item.Root>
							{/each}
						</Item.Group>
					{/if}
				</Card.Content>
			</Card.Root>
		{/if}

		<Card.Root id="import">
			<Card.Header>
				<Card.Title>{m.import_export()}</Card.Title>
				<Card.Description>{m.import_export_desc()}</Card.Description>
			</Card.Header>
			<Card.Content class="space-y-4">
				<div class="flex flex-wrap gap-2">
					<Button variant="outline" onclick={() => download(exportGedcom(current.graph, { includePrivate }), `${slug}.ged`, 'text/plain')}><Download />GEDCOM 7</Button>
					<Button variant="outline" onclick={exportJson}><Download />JSON</Button>
				</div>
				<Field.Field orientation="horizontal">
					<Switch id="inc-private" bind:checked={includePrivate} />
					<Field.Label for="inc-private">{m.include_private()}</Field.Label>
				</Field.Field>
				{#if current.canEdit}
					<div class="flex flex-wrap gap-2 border-t pt-4">
						<input bind:this={fileInput} type="file" accept=".ged,.gedcom,.csv,text/csv" class="hidden" onchange={pickFile} />
						<Button onclick={() => fileInput.click()}><Upload />{m.import_file()}</Button>
						<Button variant="ghost" onclick={() => download(CSV_TEMPLATE, 'template-sedulur.csv', 'text/csv')}><Download />{m.csv_template()}</Button>
					</div>
				{/if}
			</Card.Content>
		</Card.Root>

		<Card.Root class="border-destructive/40">
			<Card.Header>
				<Card.Title>{m.danger_zone()}</Card.Title>
				<Card.Description>{tree.role === 'local' ? m.forget_local_desc() : m.forget_desc()}</Card.Description>
			</Card.Header>
			<Card.Content><Button variant="destructive" onclick={() => (forgetOpen = true)}>{m.forget_tree()}</Button></Card.Content>
		</Card.Root>
	{/if}
</div>

<AlertDialog.Root open={!!pending} onOpenChange={(o) => !o && (pending = null)}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>{m.import_confirm({ file: pending?.source ?? '' })}</AlertDialog.Title>
			<AlertDialog.Description>
				{m.import_summary({ persons: pending?.persons.size ?? 0, families: pending?.families.size ?? 0, places: pending?.places.size ?? 0 })}
			</AlertDialog.Description>
		</AlertDialog.Header>
		{#if pending?.warnings.length}
			<ul class="max-h-40 overflow-y-auto text-xs text-muted-foreground">{#each pending.warnings as w, i (i)}<li>{w}</li>{/each}</ul>
		{/if}
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{m.cancel()}</AlertDialog.Cancel>
			<AlertDialog.Action onclick={runImport} disabled={importing}>{importing ? m.processing() : m.import_data()}</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<AlertDialog.Root bind:open={forgetOpen}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>{m.forget_tree_q()}</AlertDialog.Title>
			<AlertDialog.Description>{tree?.role === 'local' ? m.forget_local_desc() : m.forget_desc()}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>{m.cancel()}</AlertDialog.Cancel>
			<AlertDialog.Action onclick={forget}>{m.forget_tree()}</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
