<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import DonutChart from '#lib/components/app/DonutChart.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import Users from '@lucide/svelte/icons/users';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import BarChart3 from '@lucide/svelte/icons/bar-chart-3';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Bell from '@lucide/svelte/icons/bell';
	import { toast } from 'svelte-sonner';
	import { auth, type UserRole, type UserStatus } from '#lib/stores/auth.svelte.js';
	import { deceasedLabel, relativeTime, sexLabel } from '#lib/format.js';
	import { loc } from '#lib/i18n.js';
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

	type AdminTree = {
		id: string;
		name: string;
		ownerEmail: string;
		memberCount: number;
		personCount: number;
		livingCount: number;
		deceasedCount: number;
		createdAt: number;
		updatedAt: number;
	};

	type AdminPerson = {
		id: string;
		treeId: string;
		treeName: string;
		name: string;
		sex: 'M' | 'F' | 'U';
		living: boolean;
		birthYear?: number;
		privacy: 'family' | 'private';
		createdAt: number;
	};

	type Insights = {
		trees: AdminTree[];
		people: AdminPerson[];
		charts: {
			sex: { male: number; female: number; unknown: number };
			living: { living: number; deceased: number };
			providers: Record<string, number>;
			suggestions: Record<string, number>;
			otp: Record<string, number>;
			activity7d: Array<{ dateMs: number; count: number }>;
		};
	};

	type Filter = 'all' | 'pending' | 'approved' | 'blocked';
	type PeopleFilter = 'all' | 'living' | 'deceased';
	type Tab = 'overview' | 'users' | 'trees' | 'people' | 'otp' | 'notify';

	type NotifySettings = {
		newUser: boolean;
		newSuggestion: boolean;
		reminders: boolean;
		adminPhone: string;
		lastReminderDate?: string;
	};

	let tab = $state<Tab>('overview');
	let users = $state<AdminUser[] | null>(null);
	let otpLogs = $state<OtpLog[] | null>(null);
	let insights = $state<Insights | null>(null);
	let notify = $state<NotifySettings | null>(null);
	let savingNotify = $state(false);
	let sendingReminders = $state(false);
	let stats = $state({ trees: 0, members: 0 });
	let loading = $state(false);
	let busyEmail = $state<string | null>(null);
	let filter = $state<Filter>('all');
	let query = $state('');
	let treeQuery = $state('');
	let peopleQuery = $state('');
	let peopleFilter = $state<PeopleFilter>('all');

	async function load() {
		if (!auth.isSuperadmin) return;
		loading = true;
		try {
			const [usersRes, otpRes, insRes, notRes] = await Promise.all([
				fetch('/api/admin/users'),
				fetch('/api/admin/otp-logs'),
				fetch('/api/admin/insights'),
				fetch('/api/admin/notifications')
			]);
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
			if (insRes.ok) {
				insights = (await insRes.json()) as Insights;
			}
			if (notRes.ok) {
				notify = (await notRes.json()) as NotifySettings;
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

	async function updateNotify(patch: Partial<NotifySettings>) {
		if (!notify) return;
		const next = { ...notify, ...patch };
		notify = next;
		savingNotify = true;
		try {
			const res = await fetch('/api/admin/notifications', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(patch)
			});
			if (!res.ok) {
				toast.error(m.otp_phone_invalid());
				return;
			}
			toast.success(m.saved());
		} catch {
			toast.error(m.load_failed());
		} finally {
			savingNotify = false;
		}
	}

	async function sendRemindersNow() {
		sendingReminders = true;
		try {
			const res = await fetch('/api/admin/notifications/reminders', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ force: true })
			});
			const data = (await res.json().catch(() => ({}))) as { sent?: boolean; count?: number };
			if (!res.ok) {
				toast.error(m.load_failed());
				return;
			}
			if (!data.count) toast.info(m.wa_notify_none_today());
			else if (data.sent) toast.success(m.wa_notify_sent_ok({ n: data.count }));
			else toast.error(m.load_failed());
		} catch {
			toast.error(m.load_failed());
		} finally {
			sendingReminders = false;
		}
	}

	const pendingCount = $derived((users ?? []).filter((u) => u.status === 'pending').length);
	const activeCount = $derived((users ?? []).filter((u) => u.status === 'approved').length);
	const totalPeopleCount = $derived(insights?.people.length ?? 0);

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

	const filteredTrees = $derived.by(() => {
		const q = treeQuery.trim().toLowerCase();
		return (insights?.trees ?? []).filter(
			(t) => !q || t.name.toLowerCase().includes(q) || t.ownerEmail.toLowerCase().includes(q)
		);
	});

	const filteredPeople = $derived.by(() => {
		const q = peopleQuery.trim().toLowerCase();
		return (insights?.people ?? []).filter((p) => {
			if (peopleFilter === 'living' && !p.living) return false;
			if (peopleFilter === 'deceased' && p.living) return false;
			if (!q) return true;
			return p.name.toLowerCase().includes(q) || p.treeName.toLowerCase().includes(q);
		});
	});

	const topTrees = $derived(
		[...(insights?.trees ?? [])].sort((a, b) => b.personCount - a.personCount).slice(0, 6)
	);
	const maxTreePeople = $derived(Math.max(1, ...topTrees.map((t) => t.personCount)));
	const maxActivity = $derived(Math.max(1, ...(insights?.charts.activity7d ?? []).map((d) => d.count)));

	const shortDay = (ms: number) =>
		new Intl.DateTimeFormat(loc(), { weekday: 'short' }).format(new Date(ms));

	const statusLabel: Record<UserStatus, () => string> = {
		pending: m.st_pending,
		approved: m.st_active,
		rejected: m.st_rejected,
		suspended: m.st_suspended
	};

	const statusVariant = (s: UserStatus): 'default' | 'secondary' | 'destructive' | 'outline' =>
		s === 'pending' ? 'default' : s === 'approved' ? 'secondary' : s === 'rejected' ? 'destructive' : 'outline';

	const otpLabel: Record<OtpLog['status'], () => string> = {
		sent: m.otp_st_sent,
		failed: m.otp_st_failed,
		verified: m.otp_st_verified,
		expired: m.otp_st_expired
	};

	const otpVariant = (s: OtpLog['status']): 'default' | 'secondary' | 'destructive' | 'outline' =>
		s === 'verified' ? 'default' : s === 'sent' ? 'secondary' : s === 'failed' ? 'destructive' : 'outline';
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
					<p class="text-xs text-muted-foreground">{m.admin_stat_people()}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums">{totalPeopleCount}</p>
				</Card.Content>
			</Card.Root>
		</div>

		<div class="flex flex-wrap items-center gap-1.5 border-b pb-3">
			<Button size="sm" variant={tab === 'overview' ? 'default' : 'ghost'} onclick={() => (tab = 'overview')}>
				<BarChart3 />{m.admin_tab_overview()}
			</Button>
			<Button size="sm" variant={tab === 'users' ? 'default' : 'ghost'} onclick={() => (tab = 'users')}>
				<Users />{m.admin_tab_users()}{#if pendingCount} ({pendingCount}){/if}
			</Button>
			<Button size="sm" variant={tab === 'trees' ? 'default' : 'ghost'} onclick={() => (tab = 'trees')}>
				<TreeDeciduous />{m.admin_tab_trees()}
			</Button>
			<Button size="sm" variant={tab === 'people' ? 'default' : 'ghost'} onclick={() => (tab = 'people')}>
				<UserRound />{m.admin_tab_people()}
			</Button>
			<Button size="sm" variant={tab === 'otp' ? 'default' : 'ghost'} onclick={() => (tab = 'otp')}>
				<MessageCircle />{m.admin_tab_otp()}
			</Button>
			<Button size="sm" variant={tab === 'notify' ? 'default' : 'ghost'} onclick={() => (tab = 'notify')}>
				<Bell />{m.admin_tab_wa_notify()}
			</Button>
		</div>

		{#if tab === 'overview'}
			{#if !insights || loading}
				<div class="grid place-items-center py-16"><Spinner /></div>
			{:else}
				<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
					<Card.Root>
						<Card.Content class="p-4 sm:p-5">
							<DonutChart
								title={m.admin_chart_sex()}
								slices={[
									{ label: m.sex_male(), value: insights.charts.sex.male, color: '#0284c7' },
									{ label: m.sex_female(), value: insights.charts.sex.female, color: '#e11d48' },
									{ label: m.sex_unknown(), value: insights.charts.sex.unknown, color: '#94a3b8' }
								]}
							/>
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Content class="p-4 sm:p-5">
							<DonutChart
								title={m.admin_chart_living()}
								slices={[
									{ label: m.living(), value: insights.charts.living.living, color: '#10b981' },
									{ label: m.deceased(), value: insights.charts.living.deceased, color: '#64748b' }
								]}
							/>
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Content class="p-4 sm:p-5">
							<DonutChart
								title={m.admin_chart_provider()}
								slices={[
									{ label: 'Google', value: insights.charts.providers.google ?? 0, color: '#2563eb' },
									{ label: 'WhatsApp', value: insights.charts.providers.whatsapp ?? 0, color: '#16a34a' }
								]}
							/>
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Content class="p-4 sm:p-5">
							<DonutChart
								title={m.admin_chart_otp()}
								slices={[
									{ label: m.otp_st_verified(), value: insights.charts.otp.verified ?? 0, color: '#10b981' },
									{ label: m.otp_st_sent(), value: insights.charts.otp.sent ?? 0, color: '#0ea5e9' },
									{ label: m.otp_st_failed(), value: insights.charts.otp.failed ?? 0, color: '#ef4444' },
									{ label: m.otp_st_expired(), value: insights.charts.otp.expired ?? 0, color: '#94a3b8' }
								]}
							/>
						</Card.Content>
					</Card.Root>
				</div>

				<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
					<Card.Root>
						<Card.Header class="pb-3">
							<Card.Title class="text-sm font-medium">{m.admin_chart_trees()}</Card.Title>
						</Card.Header>
						<Card.Content class="space-y-3">
							{#if !topTrees.length}
								<p class="text-xs text-muted-foreground">{m.admin_no_trees()}</p>
							{:else}
								{#each topTrees as t (t.id)}
									<div class="space-y-1">
										<div class="flex items-center justify-between gap-2 text-xs">
											<span class="truncate font-medium">{t.name}</span>
											<span class="shrink-0 text-muted-foreground tabular-nums">{t.personCount}</span>
										</div>
										<div class="h-2 w-full overflow-hidden rounded-full bg-muted">
											<div
												class="h-full rounded-full bg-primary transition-all"
												style="width: {Math.max(4, Math.round((t.personCount / maxTreePeople) * 100))}%"
											></div>
										</div>
									</div>
								{/each}
							{/if}
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Header class="pb-3">
							<Card.Title class="text-sm font-medium">{m.admin_activity_7d()}</Card.Title>
						</Card.Header>
						<Card.Content>
							<div class="grid h-36 grid-cols-7 items-end gap-2 pt-4">
								{#each insights.charts.activity7d as day (day.dateMs)}
									<div class="flex h-full flex-col items-center justify-end gap-1.5">
										<span class="text-[11px] text-muted-foreground tabular-nums">{day.count}</span>
										<div class="flex w-full flex-1 items-end">
											<div
												class="w-full rounded-t bg-primary/80 transition-all"
												style="height: {day.count ? Math.max(8, Math.round((day.count / maxActivity) * 100)) : 2}%"
											></div>
										</div>
										<span class="text-[11px] text-muted-foreground">{shortDay(day.dateMs)}</span>
									</div>
								{/each}
							</div>
						</Card.Content>
					</Card.Root>
				</div>
			{/if}
		{:else if tab === 'users'}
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
		{:else if tab === 'trees'}
			<div class="flex justify-end">
				<Input class="w-full sm:max-w-xs" placeholder={m.admin_trees_search_ph()} bind:value={treeQuery} />
			</div>

			{#if !insights || loading}
				<div class="grid place-items-center py-16"><Spinner /></div>
			{:else if !filteredTrees.length}
				<Empty.Root class="border">
					<Empty.Header>
						<Empty.Media variant="icon"><TreeDeciduous /></Empty.Media>
						<Empty.Title>{m.admin_no_trees()}</Empty.Title>
					</Empty.Header>
				</Empty.Root>
			{:else}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					{#each filteredTrees as t (t.id)}
						<Card.Root>
							<Card.Header class="pb-2">
								<Card.Title class="flex items-center gap-2 text-base">
									<TreeDeciduous class="size-4 shrink-0 text-muted-foreground" />
									<span class="truncate">{t.name}</span>
								</Card.Title>
								<Card.Description class="truncate">{t.ownerEmail}</Card.Description>
							</Card.Header>
							<Card.Content class="space-y-1 text-xs text-muted-foreground">
								<p>
									{m.admin_tree_summary({
										people: t.personCount,
										living: t.livingCount,
										deceased: t.deceasedCount,
										members: t.memberCount
									})}
								</p>
								<p>{m.updated_at({ when: relativeTime(t.updatedAt) })}</p>
							</Card.Content>
						</Card.Root>
					{/each}
				</div>
			{/if}
		{:else if tab === 'people'}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-wrap gap-1.5">
					<Button size="sm" variant={peopleFilter === 'all' ? 'default' : 'outline'} onclick={() => (peopleFilter = 'all')}>{m.all()}</Button>
					<Button size="sm" variant={peopleFilter === 'living' ? 'default' : 'outline'} onclick={() => (peopleFilter = 'living')}>{m.living()}</Button>
					<Button size="sm" variant={peopleFilter === 'deceased' ? 'default' : 'outline'} onclick={() => (peopleFilter = 'deceased')}>{m.deceased()}</Button>
				</div>
				<Input class="w-full sm:max-w-xs" placeholder={m.admin_people_search_ph()} bind:value={peopleQuery} />
			</div>

			{#if !insights || loading}
				<div class="grid place-items-center py-16"><Spinner /></div>
			{:else if !filteredPeople.length}
				<Empty.Root class="border">
					<Empty.Header>
						<Empty.Media variant="icon"><UserRound /></Empty.Media>
						<Empty.Title>{m.admin_no_people()}</Empty.Title>
					</Empty.Header>
				</Empty.Root>
			{:else}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					{#each filteredPeople as p (`${p.treeId}:${p.id}`)}
						<Card.Root>
							<Card.Content class="flex items-center justify-between gap-3 p-4">
								<div class="min-w-0 space-y-1">
									<div class="flex flex-wrap items-center gap-2">
										<span class="truncate font-medium">{p.name}</span>
										{#if !p.living}<Badge variant="secondary">{deceasedLabel(p.sex)}</Badge>{/if}
										{#if p.privacy === 'private'}<Badge variant="outline">{m.private_badge()}</Badge>{/if}
									</div>
									<p class="truncate text-xs text-muted-foreground">
										{p.treeName} · {sexLabel(p.sex)}{p.birthYear ? ` · ${m.born_in({ year: p.birthYear })}` : ''}
									</p>
								</div>
							</Card.Content>
						</Card.Root>
					{/each}
				</div>
			{/if}
		{:else if tab === 'otp'}
			{#if otpLogs === null || loading}
				<div class="grid place-items-center py-16"><Spinner /></div>
			{:else if !otpLogs.length}
				<Empty.Root class="border">
					<Empty.Header>
						<Empty.Media variant="icon"><MessageCircle /></Empty.Media>
						<Empty.Title>{m.otp_logs_empty()}</Empty.Title>
					</Empty.Header>
				</Empty.Root>
			{:else}
				<Card.Root>
					<div class="divide-y">
						{#each otpLogs as log (log.id)}
							<div class="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
								<div class="min-w-0 space-y-0.5">
									<div class="flex flex-wrap items-center gap-2 text-sm">
										<span class="font-medium tabular-nums">{log.phone}</span>
										<code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wider">{log.code}</code>
									</div>
									{#if log.status === 'failed' && log.providerResponse}
										<p class="truncate text-xs text-destructive">{log.providerResponse}</p>
									{/if}
								</div>
								<div class="flex shrink-0 items-center gap-2.5">
									<Badge variant={otpVariant(log.status)}>{otpLabel[log.status]()}</Badge>
									<span class="text-xs whitespace-nowrap text-muted-foreground">{relativeTime(log.createdAt)}</span>
								</div>
							</div>
						{/each}
					</div>
				</Card.Root>
			{/if}
		{:else if tab === 'notify'}
		{#if !notify || loading}
			<div class="grid place-items-center py-16"><Spinner /></div>
		{:else}
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2"><Bell class="size-4" />{m.admin_tab_wa_notify()}</Card.Title>
					<Card.Description>{m.wa_notify_desc()}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-6">
					<form
						onsubmit={(e) => {
							e.preventDefault();
							if (notify) void updateNotify({ adminPhone: notify.adminPhone });
						}}
						class="space-y-2"
					>
						<Field.Field>
							<Field.Label for="notify-admin-phone">{m.wa_notify_admin_phone()}</Field.Label>
							<div class="flex flex-wrap gap-2">
								<Input
									id="notify-admin-phone"
									type="tel"
									inputmode="tel"
									class="max-w-xs"
									placeholder={m.otp_phone_ph()}
									bind:value={notify.adminPhone}
								/>
								<Button type="submit" size="sm" variant="outline" disabled={savingNotify}>{m.save()}</Button>
							</div>
							<Field.Description>{m.wa_notify_admin_phone_help()}</Field.Description>
						</Field.Field>
					</form>

					<div class="divide-y rounded-lg border">
						<div class="flex items-center justify-between gap-4 p-4">
							<div class="space-y-0.5">
								<p class="text-sm font-medium">{m.wa_notify_new_user()}</p>
								<p class="text-xs text-muted-foreground">{m.wa_notify_new_user_desc()}</p>
							</div>
							<Switch
								checked={notify.newUser}
								disabled={savingNotify}
								onCheckedChange={(v) => void updateNotify({ newUser: v })}
							/>
						</div>

						<div class="flex items-center justify-between gap-4 p-4">
							<div class="space-y-0.5">
								<p class="text-sm font-medium">{m.wa_notify_new_sugg()}</p>
								<p class="text-xs text-muted-foreground">{m.wa_notify_new_sugg_desc()}</p>
							</div>
							<Switch
								checked={notify.newSuggestion}
								disabled={savingNotify}
								onCheckedChange={(v) => void updateNotify({ newSuggestion: v })}
							/>
						</div>

						<div class="flex flex-wrap items-center justify-between gap-4 p-4">
							<div class="min-w-0 flex-1 space-y-0.5">
								<p class="text-sm font-medium">{m.wa_notify_reminders()}</p>
								<p class="text-xs text-muted-foreground">{m.wa_notify_reminders_desc()}</p>
							</div>
							<div class="flex items-center gap-3">
								<Button size="sm" variant="outline" disabled={sendingReminders} onclick={sendRemindersNow}>
									{m.wa_notify_send_now()}
								</Button>
								<Switch
									checked={notify.reminders}
									disabled={savingNotify}
									onCheckedChange={(v) => void updateNotify({ reminders: v })}
								/>
							</div>
						</div>
					</div>
				</Card.Content>
			</Card.Root>
		{/if}
		{/if}
	{/if}
</main>
