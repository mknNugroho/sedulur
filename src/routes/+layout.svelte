<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { ModeWatcher } from 'mode-watcher';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import WaLoginDialog from '#lib/components/app/WaLoginDialog.svelte';
	import { onMount } from 'svelte';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { appLocale } from '#lib/stores/locale.svelte.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { trackKeyboard } from '#lib/keyboard.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		document.documentElement.lang = getLocale();
		void auth.init();
		void navigator.storage?.persist?.();
		return trackKeyboard();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Sedulur</title>
</svelte:head>

<ModeWatcher />
<Toaster richColors={false} position="bottom-center" mobileOffset={{ bottom: "calc(var(--bottom-nav-h) + 12px)" }} />
{#key appLocale.version}
	{@render children()}
	<WaLoginDialog />
{/key}
