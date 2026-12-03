<script lang="ts">
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Kbd } from '#lib/components/ui/kbd/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import House from '@lucide/svelte/icons/house';
	import Users from '@lucide/svelte/icons/users';
	import Network from '@lucide/svelte/icons/network';
	import Map from '@lucide/svelte/icons/map';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import History from '@lucide/svelte/icons/history';
	import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
	import Link2 from '@lucide/svelte/icons/link-2';
	import Inbox from '@lucide/svelte/icons/inbox';
	import Settings from '@lucide/svelte/icons/settings';
	import Search from '@lucide/svelte/icons/search';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import { page } from '$app/state';
	import { current } from '#lib/stores/tree.svelte.js';
	import { sync } from '#lib/sync/manager.svelte.js';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import SearchCommand from '#lib/components/app/SearchCommand.svelte';
	import SyncIndicator from '#lib/components/app/SyncIndicator.svelte';
	import SidebarAutoClose from '#lib/components/app/SidebarAutoClose.svelte';
	import MobileNav from '#lib/components/app/MobileNav.svelte';
	import type { LayoutProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';

	let { children, params }: LayoutProps = $props();
	let searchOpen = $state(false);

	$effect(() => {
		current.open(params.treeId);
		sync.attach(params.treeId);
	});

	const base = $derived(`/t/${params.treeId}`);
	const navPrimary = $derived([
		{ href: base, label: m.nav_home(), icon: House, exact: true },
		{ href: `${base}/people`, label: m.nav_people(), icon: Users },
		{ href: `${base}/tree`, label: m.nav_tree(), icon: Network },
		{ href: `${base}/timeline`, label: m.nav_timeline(), icon: History }
	]);
	const navExplore = $derived([
		{ href: `${base}/map`, label: m.nav_map(), icon: Map, exact: false },
		{ href: `${base}/places`, label: m.nav_places(), icon: MapPin, exact: false },
		{ href: `${base}/dates`, label: m.nav_dates(), icon: CalendarHeart, exact: false },
		{ href: `${base}/kinship`, label: m.nav_kinship(), icon: Link2, exact: false }
	]);
	const nav2 = $derived([
		...(current.tree?.role !== 'local' ? [{ href: `${base}/suggestions`, label: m.nav_suggestions(), icon: Inbox, exact: false }] : []),
		{ href: `${base}/settings`, label: m.nav_tree_settings(), icon: Settings, exact: false }
	]);
	const active = (href: string, exact?: boolean) => (exact ? page.url.pathname === href : page.url.pathname.startsWith(href));
</script>

<Sidebar.Provider>
	<SidebarAutoClose />
	<Sidebar.Root collapsible="offcanvas">
		<Sidebar.Header>
			<Sidebar.Menu>
				<Sidebar.MenuItem>
					<Sidebar.MenuButton size="lg">
						{#snippet child({ props })}
							<a href={base} {...props}>
								<div class="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground"><TreeDeciduous class="size-4" /></div>
								<div class="grid min-w-0 text-left leading-tight">
									<span class="truncate font-semibold">{current.tree?.name ?? '…'}</span>
									<span class="truncate text-xs text-muted-foreground">{m.people_count({ n: current.graph.persons.size })}</span>
								</div>
							</a>
						{/snippet}
					</Sidebar.MenuButton>
				</Sidebar.MenuItem>
			</Sidebar.Menu>
		</Sidebar.Header>
		<Sidebar.Content>
			<Sidebar.Group>
				<Sidebar.GroupLabel>{m.group_tree()}</Sidebar.GroupLabel>
				<Sidebar.Menu>
					{#each navPrimary as item (item.href)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={active(item.href, item.exact)}>
								{#snippet child({ props })}
									<a href={item.href} {...props}><item.icon /><span>{item.label}</span></a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</Sidebar.Group>
			<Sidebar.Group>
				<Sidebar.GroupLabel>{m.group_explore()}</Sidebar.GroupLabel>
				<Sidebar.Menu>
					{#each navExplore as item (item.href)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={active(item.href, item.exact)}>
								{#snippet child({ props })}
									<a href={item.href} {...props}><item.icon /><span>{item.label}</span></a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</Sidebar.Group>
			<Sidebar.Group class="mt-auto">
				<Sidebar.Menu>
					{#each nav2 as item (item.href)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={active(item.href, item.exact)}>
								{#snippet child({ props })}
									<a href={item.href} {...props}><item.icon /><span>{item.label}</span></a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
					<Sidebar.MenuItem>
						<Sidebar.MenuButton>
							{#snippet child({ props })}
								<a href="/" {...props}><ArrowLeft /><span>{m.all_trees()}</span></a>
							{/snippet}
						</Sidebar.MenuButton>
					</Sidebar.MenuItem>
				</Sidebar.Menu>
			</Sidebar.Group>
		</Sidebar.Content>
	</Sidebar.Root>
	<Sidebar.Inset class="min-w-0 pb-[var(--bottom-nav-h)] print:min-h-0 print:pb-0">
		<AppHeader>
			<Sidebar.Trigger class="hidden md:inline-flex" />
			<a href={base} class="flex min-w-0 items-center gap-2 px-1 md:hidden">
				<span class="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"><TreeDeciduous class="size-4" /></span>
				<span class="truncate font-semibold">{current.tree?.name ?? 'Sedulur'}</span>
			</a>
			<Button variant="outline" class="hidden h-9 w-full max-w-sm justify-start gap-2 text-muted-foreground md:flex" onclick={() => (searchOpen = true)}>
				<Search />
				<span class="truncate">{m.search_placeholder()}</span>
				<Kbd class="ml-auto">/</Kbd>
			</Button>
			{#snippet actions()}
				<Button variant="ghost" size="icon" class="md:hidden" aria-label={m.search()} onclick={() => (searchOpen = true)}><Search /></Button>
				<SyncIndicator />
			{/snippet}
		</AppHeader>
		{#if current.missing}
			<Empty.Root class="m-4 w-auto sm:m-6 border">
				<Empty.Header>
					<Empty.Title>{m.tree_not_found()}</Empty.Title>
					<Empty.Description>{m.tree_not_found_desc()}</Empty.Description>
				</Empty.Header>
				<Empty.Content><Button href="/">{m.all_trees()}</Button></Empty.Content>
			</Empty.Root>
		{:else if !current.loaded}
			<div class="grid place-items-center py-24"><Spinner class="size-6" /></div>
		{:else}
			{#if current.tree?.demo}
				<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b bg-sky-50 px-4 py-2 text-sm text-sky-950 dark:bg-sky-950/40 dark:text-sky-100 print:hidden">
					<span>{m.demo_banner()}</span>
					<a href="/?new=1" class="font-medium underline underline-offset-4">{m.demo_banner_cta()}</a>
				</div>
			{/if}
			{#if current.isReader}
				<div class="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 print:hidden">{m.reader_banner()}</div>
			{/if}
			{@render children()}
		{/if}
	</Sidebar.Inset>
	<MobileNav {base} />
</Sidebar.Provider>

<SearchCommand bind:open={searchOpen} />
