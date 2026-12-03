<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import UserCog from '@lucide/svelte/icons/user-cog';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Mail from '@lucide/svelte/icons/mail';
	import { toast } from 'svelte-sonner';
	import { auth, type User } from '#lib/stores/auth.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	let name = $state('');
	let savingName = $state(false);

	let phoneDialogOpen = $state(false);
	let phoneStep = $state<'phone' | 'otp'>('phone');
	let newPhone = $state('');
	let otpCode = $state('');
	let phoneBusy = $state(false);
	let cooldown = $state(0);

	$effect(() => {
		if (auth.user?.name && !name) {
			name = auth.user.name;
		}
	});

	$effect(() => {
		if (cooldown <= 0) return;
		const id = setInterval(() => {
			cooldown = Math.max(0, cooldown - 1);
		}, 1000);
		return () => clearInterval(id);
	});

	$effect(() => {
		if (!phoneDialogOpen) {
			phoneStep = 'phone';
			otpCode = '';
		}
	});

	const hasGoogleEmail = $derived(!!auth.user?.email && !auth.user.email.startsWith('wa:'));

	async function saveName(e: SubmitEvent) {
		e.preventDefault();
		if (!name.trim() || savingName) return;
		savingName = true;
		try {
			const res = await fetch('/api/profile', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: name.trim() })
			});
			const data = (await res.json().catch(() => ({}))) as { user?: User };
			if (!res.ok || !data.user) throw new Error(`${res.status}`);
			auth.completeSession(data.user);
			toast.success(m.saved());
		} catch {
			toast.error(m.load_failed());
		} finally {
			savingName = false;
		}
	}

	async function requestPhoneOtp(e?: SubmitEvent) {
		e?.preventDefault();
		if (!newPhone.trim() || phoneBusy) return;
		phoneBusy = true;
		try {
			const res = await fetch('/api/profile/phone/request', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ phone: newPhone.trim() })
			});
			const data = (await res.json().catch(() => ({}))) as { sent?: boolean; message?: string; retryAfter?: number };
			if (res.status === 429) {
				if (data.retryAfter) {
					cooldown = data.retryAfter;
					toast.error(m.otp_cooldown({ n: data.retryAfter }));
				} else {
					toast.error(m.load_failed());
				}
				return;
			}
			if (res.status === 409 || data.message === 'phone_in_use') {
				toast.error(m.phone_in_use());
				return;
			}
			if (res.status === 400) {
				toast.error(m.otp_phone_invalid());
				return;
			}
			if (!res.ok) {
				toast.error(m.load_failed());
				return;
			}
			phoneStep = 'otp';
			cooldown = 60;
			if (data.sent) toast.success(m.otp_sent());
			else toast.warning(m.otp_failed_delivery());
		} catch {
			toast.error(m.load_failed());
		} finally {
			phoneBusy = false;
		}
	}

	async function verifyPhoneOtp(e: SubmitEvent) {
		e.preventDefault();
		if (otpCode.replace(/\D/g, '').length !== 6 || phoneBusy) return;
		phoneBusy = true;
		try {
			const res = await fetch('/api/profile/phone/verify', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ phone: newPhone.trim(), code: otpCode.trim() })
			});
			const data = (await res.json().catch(() => ({}))) as { user?: User; message?: string };
			if (res.status === 409 || data.message === 'phone_in_use') {
				toast.error(m.phone_in_use());
				return;
			}
			if (!res.ok || !data.user) {
				if (data.message === 'otp_expired') toast.error(m.otp_expired());
				else toast.error(m.otp_invalid());
				return;
			}
			auth.completeSession(data.user);
			phoneDialogOpen = false;
			newPhone = '';
			toast.success(m.phone_updated());
		} catch {
			toast.error(m.load_failed());
		} finally {
			phoneBusy = false;
		}
	}
</script>

<AppHeader />

<main class="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
	{#if auth.status === 'loading'}
		<div class="grid place-items-center py-24"><Spinner class="size-6" /></div>
	{:else if !auth.user}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><UserCog /></Empty.Media>
				<Empty.Title>{m.profile_title()}</Empty.Title>
			</Empty.Header>
			<Empty.Content>
				<Button href="/">{m.nav_home()}</Button>
			</Empty.Content>
		</Empty.Root>
	{:else}
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">{m.profile_title()}</h1>
			<p class="text-sm text-muted-foreground">{m.profile_desc()}</p>
		</div>

		<Card.Root>
			<Card.Content class="p-4 sm:p-6">
				<form onsubmit={saveName} class="space-y-4">
					<Field.Field>
						<Field.Label for="profile-name">{m.profile_name()}</Field.Label>
						<Input id="profile-name" bind:value={name} required />
					</Field.Field>
					<Button type="submit" disabled={savingName || !name.trim()}>
						{#if savingName}<Spinner />{/if}{m.save()}
					</Button>
				</form>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title class="flex items-center gap-2 text-base"><Mail class="size-4" />Google</Card.Title>
				<Card.Description>{m.link_google_desc()}</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-wrap items-center justify-between gap-3">
				<div>
					{#if hasGoogleEmail}
						<div class="flex items-center gap-2">
							<span class="text-sm font-medium">{auth.user.email}</span>
							<Badge variant="secondary">{m.st_active()}</Badge>
						</div>
					{:else}
						<span class="text-sm text-muted-foreground">{m.not_linked()}</span>
					{/if}
				</div>
				{#if auth.config.authConfigured}
					<Button variant="outline" size="sm" onclick={() => auth.login('/profile', 'link')}>
						{hasGoogleEmail ? m.switch_google() : m.link_google()}
					</Button>
				{/if}
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title class="flex items-center gap-2 text-base"><MessageCircle class="size-4" />{m.phone()}</Card.Title>
			</Card.Header>
			<Card.Content class="flex flex-wrap items-center justify-between gap-3">
				<div>
					{#if auth.user.phone}
						<div class="flex items-center gap-2">
							<span class="text-sm font-medium tabular-nums">{auth.user.phone}</span>
							<Badge variant="secondary">{m.st_active()}</Badge>
						</div>
					{:else}
						<span class="text-sm text-muted-foreground">{m.not_linked()}</span>
					{/if}
				</div>
				<Button
					variant="outline"
					size="sm"
					onclick={() => {
						newPhone = auth.user?.phone ?? '';
						phoneDialogOpen = true;
					}}
				>
					{m.change_phone()}
				</Button>
			</Card.Content>
		</Card.Root>
	{/if}
</main>

<Dialog.Root bind:open={phoneDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.change_phone()}</Dialog.Title>
			<Dialog.Description>{m.wa_login_desc()}</Dialog.Description>
		</Dialog.Header>
		{#if phoneStep === 'phone'}
			<form onsubmit={requestPhoneOtp} class="space-y-4">
				<Field.Field>
					<Field.Label for="new-wa-phone">{m.phone()}</Field.Label>
					<Input
						id="new-wa-phone"
						type="tel"
						inputmode="tel"
						autocomplete="tel"
						placeholder={m.otp_phone_ph()}
						bind:value={newPhone}
						required
					/>
				</Field.Field>
				<Dialog.Footer>
					<Button type="submit" disabled={phoneBusy || !newPhone.trim()}>
						{#if phoneBusy}<Spinner />{/if}{m.otp_send()}
					</Button>
				</Dialog.Footer>
			</form>
		{:else}
			<form onsubmit={verifyPhoneOtp} class="space-y-4">
				<Field.Field>
					<Field.Label for="verify-wa-code">{m.otp_code()}</Field.Label>
					<Input
						id="verify-wa-code"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength={6}
						placeholder="123456"
						bind:value={otpCode}
						required
					/>
				</Field.Field>
				<Dialog.Footer class="flex-wrap justify-between gap-2">
					<Button type="button" variant="outline" disabled={phoneBusy || cooldown > 0} onclick={() => requestPhoneOtp()}>
						{cooldown > 0 ? m.otp_resend({ n: cooldown }) : m.otp_send()}
					</Button>
					<Button type="submit" disabled={phoneBusy || otpCode.replace(/\D/g, '').length !== 6}>
						{#if phoneBusy}<Spinner />{/if}{m.verify_and_save()}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
