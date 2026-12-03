<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import Cloud from '@lucide/svelte/icons/cloud';
	import CloudOff from '@lucide/svelte/icons/cloud-off';
	import CloudAlert from '@lucide/svelte/icons/cloud-alert';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import HardDrive from '@lucide/svelte/icons/hard-drive';
	import { sync } from '#lib/sync/manager.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { relativeTime } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	const label = $derived.by(() => {
		if (sync.status === 'local') return m.sync_local();
		if (sync.status === 'syncing') return m.sync_running();
		if (sync.status === 'offline') return m.sync_offline();
		if (sync.status === 'error') return m.sync_error();
		if (sync.pending) return m.sync_pending({ n: sync.pending });
		return m.sync_done();
	});
	const errorText = $derived(sync.error === 'auth' ? m.sync_err_auth() : sync.error === 'folder_missing' ? m.sync_err_folder() : sync.error);
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="sm" class="gap-2" aria-label={label}>
				{#if sync.status === 'local'}
					<HardDrive />
				{:else if sync.status === 'syncing'}
					<RefreshCw class="animate-spin" />
				{:else if sync.status === 'offline'}
					<CloudOff />
				{:else if sync.status === 'error'}
					<CloudAlert class="text-destructive" />
				{:else}
					<Cloud class={sync.pending ? 'text-amber-600' : ''} />
				{/if}
				<span class="hidden text-xs sm:inline">{label}</span>
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content class="w-72 space-y-3" align="end">
		<div>
			<p class="text-sm font-medium">{label}</p>
			{#if sync.status !== 'local'}
				<p class="text-xs text-muted-foreground">{m.last_synced({ when: relativeTime(sync.lastSyncAt) })}</p>
			{:else}
				<p class="text-xs text-muted-foreground">{m.sync_local_help()}</p>
			{/if}
			{#if sync.status === 'error' && errorText}
				<p class="mt-1 text-xs text-destructive">{errorText}</p>
			{/if}
		</div>
		{#if sync.status !== 'local'}
			{#if sync.error === 'auth'}
				<Button size="sm" class="w-full" onclick={() => auth.login()}>{m.login_again()}</Button>
			{:else}
				<Button size="sm" class="w-full" disabled={sync.status === 'syncing'} onclick={() => sync.syncNow()}>
					<RefreshCw />
					{m.sync_now()}
				</Button>
			{/if}
			<label class="flex items-center justify-between gap-2 text-sm">
				{m.auto_sync()}
				<Switch bind:checked={settings.autoSync} />
			</label>
			<p class="text-xs text-muted-foreground">{settings.autoSync ? m.auto_sync_on_help() : m.auto_sync_off_help()}</p>
		{/if}
	</Popover.Content>
</Popover.Root>
