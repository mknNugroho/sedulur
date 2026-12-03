<script lang="ts">
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Settings from '@lucide/svelte/icons/settings';
	import Shield from '@lucide/svelte/icons/shield';
	import UserCog from '@lucide/svelte/icons/user-cog';
	import LogOut from '@lucide/svelte/icons/log-out';
	import LogIn from '@lucide/svelte/icons/log-in';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Languages from '@lucide/svelte/icons/languages';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import { toggleMode, mode } from 'mode-watcher';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { appLocale } from '#lib/stores/locale.svelte.js';
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';

	let { children, actions }: { children?: Snippet; actions?: Snippet } = $props();

	const otherLanguage = $derived(appLocale.current === 'id' ? 'English' : 'Bahasa Indonesia');
	const switchLanguage = () => appLocale.set(appLocale.current === 'id' ? 'en' : 'id');
</script>

{#snippet menuItems()}
	<DropdownMenu.Item onclick={toggleMode}>
		{#if mode.current === 'dark'}<Sun />{m.theme_light()}{:else}<Moon />{m.theme_dark()}{/if}
	</DropdownMenu.Item>
	<DropdownMenu.Item onclick={switchLanguage}><Languages />{otherLanguage}</DropdownMenu.Item>
	<DropdownMenu.Item>
		{#snippet child({ props })}<a href="/settings" {...props}><Settings />{m.settings()}</a>{/snippet}
	</DropdownMenu.Item>
{/snippet}

<header class="sticky top-0 z-20 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/75 print:hidden">
	<div class="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-4 {children ? '' : 'mx-auto w-full max-w-5xl sm:px-6'}">
		<div class="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
			{#if children}
				{@render children()}
			{:else}
				<a href="/" class="inline-flex h-10 items-center gap-2 font-semibold sm:-ml-2 sm:px-2"><TreeDeciduous class="size-5" />Sedulur</a>
			{/if}
		</div>
		<div class="flex shrink-0 items-center gap-0.5 sm:gap-1">
			{@render actions?.()}
			<Button variant="ghost" size="icon" class="hidden sm:inline-flex" aria-label={m.toggle_theme()} onclick={toggleMode}>
				{#if mode.current === 'dark'}<Sun />{:else}<Moon />{/if}
			</Button>
			{#if auth.user}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="icon" class="rounded-full" aria-label={m.account()}>
								<Avatar.Root class="size-8">
									{#if auth.user?.picture}<Avatar.Image src={auth.user.picture} alt="" referrerpolicy="no-referrer" />{/if}
									<Avatar.Fallback>{(auth.user?.name ?? auth.user?.email ?? '?')[0].toUpperCase()}</Avatar.Fallback>
								</Avatar.Root>
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" class="w-60">
						<DropdownMenu.Label class="font-normal">
							<div class="truncate text-sm font-medium">{auth.user.name}</div>
							<div class="truncate text-xs text-muted-foreground">{auth.user.phone ?? auth.user.email}</div>
						</DropdownMenu.Label>
						<DropdownMenu.Separator />
						<DropdownMenu.Item>
							{#snippet child({ props })}<a href="/profile" {...props}><UserCog />{m.open_profile()}</a>{/snippet}
						</DropdownMenu.Item>
						{#if auth.isSuperadmin}
							<DropdownMenu.Item>
								{#snippet child({ props })}<a href="/admin" {...props}><Shield />{m.admin_panel()}</a>{/snippet}
							</DropdownMenu.Item>
						{/if}
						{@render menuItems()}
						<DropdownMenu.Separator />
						<DropdownMenu.Item onclick={() => auth.logout().then(() => (location.href = '/'))}><LogOut />{m.logout()}</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{:else}
				<Button variant="ghost" size="icon" class="hidden sm:inline-flex" aria-label={m.language()} onclick={switchLanguage}><Languages /></Button>
				<Button variant="ghost" size="icon" class="hidden sm:inline-flex" href="/settings" aria-label={m.settings()}><Settings /></Button>
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="icon" class="sm:hidden" aria-label={m.more()}><EllipsisVertical /></Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" class="w-56">
						{@render menuItems()}
						{#if auth.config.authConfigured || auth.config.waAuthConfigured}
							<DropdownMenu.Separator />
							{#if auth.config.authConfigured}
								<DropdownMenu.Item onclick={() => auth.login()}><LogIn />{m.login_google()}</DropdownMenu.Item>
							{/if}
							{#if auth.config.waAuthConfigured}
								<DropdownMenu.Item onclick={() => (auth.waDialogOpen = true)}><MessageCircle />{m.login_wa()}</DropdownMenu.Item>
							{/if}
						{/if}
					</DropdownMenu.Content>
				</DropdownMenu.Root>
				{#if auth.config.waAuthConfigured}
					<Button size="sm" variant="outline" class="hidden sm:inline-flex" onclick={() => (auth.waDialogOpen = true)}>
						<MessageCircle />{m.login_wa()}
					</Button>
				{/if}
				{#if auth.config.authConfigured}
					<Button size="sm" class="hidden sm:inline-flex" onclick={() => auth.login()}>{m.login()}</Button>
				{/if}
			{/if}
		</div>
	</div>
</header>
