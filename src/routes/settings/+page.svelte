<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { VOCABS, type Vocab } from '#lib/kinship/kinship.js';
	import { appLocale } from '#lib/stores/locale.svelte.js';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import { m } from '#lib/paraglide/messages.js';
	import { goto } from '$app/navigation';
	import { onboarding } from '#lib/stores/onboarding.svelte.js';

	let storage = $state<{ usage?: number; quota?: number } | null>(null);
	$effect(() => {
		void navigator.storage?.estimate?.().then((e) => (storage = e));
	});
	const mb = (n?: number) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : '—');
</script>

<AppHeader />
<main class="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
	<h1 class="text-2xl font-semibold tracking-tight">{m.settings()}</h1>
	<Card.Root>
		<Card.Header><Card.Title>{m.appearance()}</Card.Title></Card.Header>
		<Card.Content>
			<Field.Group>
				<Field.Field>
					<Field.Label>{m.language()}</Field.Label>
					<Select.Root type="single" value={appLocale.current} onValueChange={(v) => appLocale.set(v as 'id' | 'en')}>
						<Select.Trigger class="w-full">{appLocale.current === 'id' ? 'Bahasa Indonesia' : 'English'}</Select.Trigger>
						<Select.Content>
							<Select.Item value="id">Bahasa Indonesia</Select.Item>
							<Select.Item value="en">English</Select.Item>
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.theme()}</Field.Label>
					<Select.Root type="single" value={userPrefersMode.current} onValueChange={(v) => setMode(v as 'light' | 'dark' | 'system')}>
						<Select.Trigger class="w-full">{userPrefersMode.current === 'dark' ? m.theme_dark() : userPrefersMode.current === 'light' ? m.theme_light() : m.theme_system()}</Select.Trigger>
						<Select.Content>
							<Select.Item value="system">{m.theme_system()}</Select.Item>
							<Select.Item value="light">{m.theme_light()}</Select.Item>
							<Select.Item value="dark">{m.theme_dark()}</Select.Item>
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label>{m.default_vocab()}</Field.Label>
					<Select.Root type="single" value={settings.vocab} onValueChange={(v) => (settings.vocab = v as Vocab)}>
						<Select.Trigger class="w-full">{VOCABS.find((v) => v.id === settings.vocab)?.label}</Select.Trigger>
						<Select.Content>{#each VOCABS as v (v.id)}<Select.Item value={v.id}>{v.label}</Select.Item>{/each}</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Switch id="g-hijri" bind:checked={settings.showHijri} />
					<Field.Label for="g-hijri">{m.show_hijri()}</Field.Label>
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Switch id="g-jawa" bind:checked={settings.showJavanese} />
					<Field.Label for="g-jawa">{m.show_javanese()}</Field.Label>
				</Field.Field>
			</Field.Group>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{m.sync_settings()}</Card.Title>
			<Card.Description>{m.sync_settings_desc()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<Field.Group>
				<Field.Field orientation="horizontal">
					<Switch id="g-auto" bind:checked={settings.autoSync} />
					<Field.Content>
						<Field.Label for="g-auto">{m.auto_sync()}</Field.Label>
						<Field.Description>{settings.autoSync ? m.auto_sync_on_help() : m.auto_sync_off_help()}</Field.Description>
					</Field.Content>
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Switch id="g-wifi" bind:checked={settings.photosWifiOnly} />
					<Field.Content>
						<Field.Label for="g-wifi">{m.photos_wifi_only()}</Field.Label>
						<Field.Description>{m.photos_wifi_only_help()}</Field.Description>
					</Field.Content>
				</Field.Field>
				<p class="text-sm text-muted-foreground">{m.storage_used({ used: mb(storage?.usage), quota: mb(storage?.quota) })}</p>
			</Field.Group>
		</Card.Content>
	</Card.Root>

	{#if auth.user}
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.account()}</Card.Title>
				<Card.Description>{auth.user.email}</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-wrap gap-2">
				<Button variant="outline" href="https://myaccount.google.com/connections" target="_blank" rel="noopener">{m.manage_google_access()}</Button>
				<Button variant="destructive" onclick={() => auth.logout().then(() => (location.href = '/'))}>{m.logout()}</Button>
			</Card.Content>
		</Card.Root>
	{/if}
	<Button variant="outline" class="w-full" onclick={() => { onboarding.reset(); void goto('/'); }}>{m.replay_onboarding()}</Button>
	<p class="text-center text-xs text-muted-foreground"><a href="/privacy" class="hover:underline">{m.privacy()}</a> · <a href="/terms" class="hover:underline">{m.terms()}</a></p>
</main>
