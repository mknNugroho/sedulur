<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import Users from '@lucide/svelte/icons/users';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import { toast } from 'svelte-sonner';
	import { auth, type UserRole, type UserStatus } from '#lib/stores/auth.svelte.js';
	import { relativeTime } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	type AdminUser = {
		email: string;
		name?: string;
		picture?: string;
		phone?: string;
		authProvider?: 'google' | 'whatsapp';
		role: UserRole;
		status: UserStatus;
		note?: string;
		createdAt: number;
		approvedAt?: number;
		approvedBy?: string;
		lastLoginAt: number;
	};

	type OtpLog = {
		id: string;
		phone: string;
		code: string;
		status: 'sent' | 'failed' | 'verified' | 'expired';
		providerResponse?: string;
		createdAt: number;
	};

	type Filter = 'all' | 'pending' | 'approved' | 'blocked';
	type Tab = 'users' | 'otp';

	let tab = $state<Tab>('users');
	let users = $state<AdminUser[] | null>(null);
	let otpLogs = $state<OtpLog[] | null>(null);
	let stats = $state({ trees: 0, members: 0 });
	let loading = $state(false);
	let busyEmail = $state<string | null>(null);
	let filter = $state<Filter>('all');
	let query = $state('');

	async function load() {
		if (!auth.isSuperadmin) return;
		loading = true;
		try {
			const [usersRes, otpRes] = await Promise.all([fetch('/api/admin/users'), fetch('/api/admin/otp-logs')]);
			if (!usersRes.ok) throw new Error(`${usersRes.status}`);
			const data = (await usersRes.json()) as { users: AdminUser[]; stats: { trees: number; members: number } };
			users = data.users;
			stats = data.stats;
			if (otpRes.ok) {
				const otpData = (await otpRes.json()) as { logs: OtpLog[] };
				otpLogs = otpData.logs;
			} else {
				otpLogs ??= [];
			}
		} catch {
			toast.error(m.load_failed());
			users ??= [];
			otpLogs ??= [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (auth.status === 'signed-in' && auth.isSuperadmin && users === null) {
			void load();
		}
	});

	async function setStatus(email: string, status: Exclude<UserStatus, 'pending'>) {
		busyEmail = email;
		try {
			const res = await fetch('/api/admin/users', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ email, status })
			});
			if (!res.ok) throw new Error(`${res.status}`);
			toast.success(m.account_status_updated());
			await load();
		} catch {
			toast.error(m.load_failed());
		} finally {
			busyEmail = null;
		}
	}

	const pendingCount = $derived((users ?? []).filter((u) => u.status === 'pending').length);
	const activeCount = $derived((users ?? []).filter((u) => u.status === 'approved').length);

	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return (users ?? []).filter((u) => {
			if (filter === 'pending' && u.status !== 'pending') return false;
			if (filter === 'approved' && u.status !== 'approved') return false;
			if (filter === 'blocked' && u.status !== 'rejected' && u.status !== 'suspended') return false;
			if (!q) return true;
			return (
				u.email.toLowerCase().includes(q) ||
				(u.phone?.toLowerCase().includes(q) ?? false) ||
				(u.name?.toLowerCase().includes(q) ?? false)
			);
		});
	});

	const otpLabel: Record<OtpLog['status'], () => string> = {
		sent: m.otp_st_sent,
		failed: m.otp_st_failed,
		verified: m.otp_st_verified,
		expired: m.otp_st_expired
	};

	const otpVariant = (s: OtpLog['status']): 'default' | 'secondary' | 'destructive' | 'outline' =>
		s === 'verified' ? 'default' : s === 'sent' ? 'secondary' : s === 'failed' ? 'destructive' : 'outline';

	const statusLabel: Record<UserStatus, () => string> = {
		pending: m.st_pending,
		approved: m.st_active,
		rejected: m.st_rejected,
		suspended: m.st_suspended
	};

	const statusVariant = (s: UserStatus): 'default' | 'secondary' | 'destructive' | 'outline' =>
		s === 'pending' ? 'default' : s === 'approved' ? 'secondary' : s === 'rejected' ? 'destructive' : 'outline';
</script>

<AppHeader />

<main class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	{#if auth.status === 'loading'}
		<div class="grid place-items-center py-24"><Spinner class="size-6" /></div>
	{:else if !auth.isSuperadmin}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><ShieldAlert /></Empty.Media>
				<Empty.Title>{m.forbidden_title()}</Empty.Title>
				<Empty.Description>{m.forbidden_desc()}</Empty.Description>
			</Empty.Header>
			<Empty.Content>
				<Button href="/">{m.nav_home()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else}
		<div class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<h1 class="text-2xl font-semibold tracking-tight">{m.admin_panel()}</h1>
				<p class="text-sm text-muted-foreground">{m.admin_panel_desc()}</p>
			</div>
			<Button variant="outline" size="sm" onclick={load} disabled={loading}>
				<RefreshCw class={loading ? 'animate-spin' : ''} />{m.refresh()}
			</Button>
		</div>

		<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
			<Card.Root>
				<Card.Content class="p-4">
					<p class="text-xs text-muted-foreground">{m.admin_stat_pending()}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums">{pendingCount}</p>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Content class="p-4">
					<p class="text-xs text-muted-foreground">{m.admin_stat_active()}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums">{activeCount}</p>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Content class="p-4">
					<p class="text-xs text-muted-foreground">{m.admin_stat_trees()}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums">{stats.trees}</p>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Content class="p-4">
					<p class="text-xs text-muted-foreground">{m.admin_stat_members()}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums">{stats.members}</p>
				</Card.Content>
			</Card.Root>
		</div>

		<div class="flex flex-wrap items-center gap-2 border-b pb-3">
			<Button size="sm" variant={tab === 'users' ? 'default' : 'ghost'} onclick={() => (tab = 'users')}>
				<Users />{m.admin_tab_users()}
			</Button>
			<Button size="sm" variant={tab === 'otp' ? 'default' : 'ghost'} onclick={() => (tab = 'otp')}>
				<MessageCircle />{m.admin_tab_otp()}
			</Button>
		</div>

		{#if tab === 'users'}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-wrap gap-1.5">
					<Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onclick={() => (filter = 'all')}>{m.all()}</Button>
					<Button size="sm" variant={filter === 'pending' ? 'default' : 'outline'} onclick={() => (filter = 'pending')}>
						{m.st_pending()}{#if pendingCount} ({pendingCount}){/if}
					</Button>
					<Button size="sm" variant={filter === 'approved' ? 'default' : 'outline'} onclick={() => (filter = 'approved')}>{m.st_active()}</Button>
					<Button size="sm" variant={filter === 'blocked' ? 'default' : 'outline'} onclick={() => (filter = 'blocked')}>
						{m.st_rejected()} / {m.st_suspended()}
					</Button>
				</div>
				<Input class="w-full sm:max-w-xs" placeholder={m.admin_search_ph()} bind:value={query} />
			</div>

			{#if users === null || loading}
				<div class="grid place-items-center py-16"><Spinner /></div>
			{:else if !filtered.length}
				<Empty.Root class="border">
					<Empty.Header>
						<Empty.Media variant="icon"><Users /></Empty.Media>
						<Empty.Title>{m.admin_no_users()}</Empty.Title>
					</Empty.Header>
				</Empty.Root>
			{:else}
				<div class="space-y-3">
					{#each filtered as u (u.email)}
						<Card.Root>
							<Card.Content class="flex flex-wrap items-center justify-between gap-3 p-4">
								<div class="flex min-w-0 items-center gap-3">
									<Avatar.Root class="size-10 shrink-0">
										{#if u.picture}<Avatar.Image src={u.picture} alt="" referrerpolicy="no-referrer" />{/if}
										<Avatar.Fallback>{(u.name ?? u.phone ?? u.email)[0].toUpperCase()}</Avatar.Fallback>
									</Avatar.Root>
									<div class="min-w-0 space-y-0.5">
										<div class="flex flex-wrap items-center gap-2">
											<span class="truncate font-medium">{u.name ?? u.phone ?? u.email}</span>
											{#if u.role === 'superadmin'}
												<Badge variant="secondary">{m.role_superadmin()}</Badge>
											{:else}
												<Badge variant={statusVariant(u.status)}>{statusLabel[u.status]()}</Badge>
											{/if}
											<Badge variant="outline">{u.authProvider === 'whatsapp' ? 'WhatsApp' : 'Google'}</Badge>
										</div>
										<p class="truncate text-xs text-muted-foreground">{u.phone ?? u.email}</p>
										<p class="text-xs text-muted-foreground">
											{m.registered_at({ when: relativeTime(u.createdAt) })} · {m.last_login({ when: relativeTime(u.lastLoginAt) })}
										</p>
									</div>
								</div>
								{#if u.role !== 'superadmin'}
									<div class="flex flex-wrap gap-2">
										{#if u.status === 'pending'}
											<Button variant="outline" size="sm" disabled={busyEmail === u.email} onclick={() => setStatus(u.email, 'rejected')}>
												{m.reject()}
											</Button>
											<Button size="sm" disabled={busyEmail === u.email} onclick={() => setStatus(u.email, 'approved')}>
												{m.approve()}
											</Button>
										{:else if u.status === 'approved'}
											<Button variant="outline" size="sm" disabled={busyEmail === u.email} onclick={() => setStatus(u.email, 'suspended')}>
												{m.suspend()}
											</Button>
										{:else}
											<Button size="sm" disabled={busyEmail === u.email} onclick={() => setStatus(u.email, 'approved')}>
												{m.activate()}
											</Button>
										{/if}
									</div>
								{/if}
							</Card.Content>
						</Card.Root>
					{/each}
				</div>
			{/if}
		{:else if otpLogs === null || loading}
			<div class="grid place-items-center py-16"><Spinner /></div>
		{:else if !otpLogs.length}
			<Empty.Root class="border">
				<Empty.Header>
					<Empty.Media variant="icon"><MessageCircle /></Empty.Media>
					<Empty.Title>{m.otp_logs_empty()}</Empty.Title>
				</Empty.Header>
			</Empty.Root>
		{:else}
			<div class="space-y-3">
				{#each otpLogs as log (log.id)}
					<Card.Root>
						<Card.Content class="flex flex-wrap items-center justify-between gap-3 p-4">
							<div class="min-w-0 space-y-1">
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-medium tabular-nums">{log.phone}</span>
									<Badge variant="outline" class="font-mono tracking-wider">{log.code}</Badge>
									<Badge variant={otpVariant(log.status)}>{otpLabel[log.status]()}</Badge>
								</div>
								{#if log.providerResponse}
									<p class="truncate text-xs text-muted-foreground">{log.providerResponse}</p>
								{/if}
							</div>
							<span class="text-xs text-muted-foreground">{relativeTime(log.createdAt)}</span>
						</Card.Content>
					</Card.Root>
				{/each}
			</div>
		{/if}
	{/if}
</main>
