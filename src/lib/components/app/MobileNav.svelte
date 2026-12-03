<script lang="ts">
	import House from '@lucide/svelte/icons/house';
	import Users from '@lucide/svelte/icons/users';
	import Network from '@lucide/svelte/icons/network';
	import Map from '@lucide/svelte/icons/map';
	import Menu from '@lucide/svelte/icons/menu';
	import { page } from '$app/state';
	import { useSidebar } from '#lib/components/ui/sidebar/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { onboarding } from '#lib/stores/onboarding.svelte.js';
	import Tip from './Tip.svelte';

	let { base }: { base: string } = $props();
	const sidebar = useSidebar();

	const items = $derived([
		{ href: base, label: m.nav_home(), icon: House, exact: true },
		{ href: `${base}/people`, label: m.nav_people(), icon: Users },
		{ href: `${base}/tree`, label: m.nav_tree(), icon: Network },
		{ href: `${base}/map`, label: m.nav_map(), icon: Map }
	]);
	const path = $derived(page.url.pathname);
	const isActive = (href: string, exact?: boolean) => (exact ? path === href : path.startsWith(href));
	const moreActive = $derived(!items.some((i) => isActive(i.href, i.exact)) && !path.includes('/p/'));
</script>

{#if current.graph.persons.size >= 3 && path === base}
	<div class="fixed inset-x-3 bottom-[calc(var(--bottom-nav-h)+10px)] z-30 md:hidden print:hidden">
		<Tip tip="nav" text={m.tip_nav()} caret="down" caretClass="left-[calc(50%-6px)]" />
	</div>
{/if}

<nav data-bottom-nav class="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-safe backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden print:hidden" aria-label="Menu">
	<ul class="mx-auto grid h-16 max-w-md grid-cols-5">
		{#each items as item (item.href)}
			{@const on = isActive(item.href, item.exact)}
			<li>
				<a
					href={item.href}
					aria-current={on ? 'page' : undefined}
					onclick={() => !item.exact && onboarding.dismissTip('nav')}
					class="flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors {on ? 'text-foreground' : 'text-muted-foreground'}"
				>
					<span class="grid h-7 w-12 place-items-center rounded-full transition-colors {on ? 'bg-accent' : ''}"><item.icon class="size-5" /></span>
					{item.label}
				</a>
			</li>
		{/each}
		<li>
			<button
				type="button"
				onclick={() => {
					onboarding.dismissTip('nav');
					sidebar.setOpenMobile(true);
				}}
				class="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium {moreActive ? 'text-foreground' : 'text-muted-foreground'}"
			>
				<span class="grid h-7 w-12 place-items-center rounded-full {moreActive ? 'bg-accent' : ''}"><Menu class="size-5" /></span>
				{m.more()}
			</button>
		</li>
	</ul>
</nav>
