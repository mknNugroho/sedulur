<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import X from '@lucide/svelte/icons/x';
	import { toast } from 'svelte-sonner';
	import { auth, type User } from '#lib/stores/auth.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	type RecentWa = { phone: string; name?: string };
	const HISTORY_KEY = 'sedulur.wa_history';

	let step = $state<'phone' | 'otp'>('phone');
	let phone = $state('');
	let name = $state('');
	let code = $state('');
	let busy = $state(false);
	let cooldown = $state(0);
	let isRegistered = $state(false);
	let history = $state<RecentWa[]>([]);

	function loadHistory(): RecentWa[] {
		try {
			const raw = localStorage.getItem(HISTORY_KEY);
			const parsed = raw ? (JSON.parse(raw) as RecentWa[]) : [];
			return Array.isArray(parsed) ? parsed.filter((x) => typeof x?.phone === 'string') : [];
		} catch {
			return [];
		}
	}

	function saveHistory(entry: RecentWa) {
		const next = [entry, ...loadHistory().filter((x) => x.phone !== entry.phone)].slice(0, 5);
		history = next;
		try {
			localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
		} catch {
			// ignore storage quota errors
		}
	}

	function removeHistory(targetPhone: string) {
		const next = history.filter((x) => x.phone !== targetPhone);
		history = next;
		try {
			localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
		} catch {
			// ignore
		}
	}

	function pickRecent(entry: RecentWa) {
		phone = entry.phone;
		name = entry.name ?? '';
		void requestOtp();
	}

	$effect(() => {
		if (cooldown <= 0) return;
		const id = setInterval(() => {
			cooldown = Math.max(0, cooldown - 1);
		}, 1000);
		return () => clearInterval(id);
	});

	$effect(() => {
		if (auth.waDialogOpen) {
			history = loadHistory();
		} else {
			step = 'phone';
			code = '';
			isRegistered = false;
		}
	});

	async function requestOtp(e?: SubmitEvent) {
		e?.preventDefault();
		if (!phone.trim() || busy) return;
		busy = true;
		try {
			const res = await fetch('/api/auth/wa/request', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ phone: phone.trim() })
			});
			const data = (await res.json().catch(() => ({}))) as { sent?: boolean; registered?: boolean; error?: string; message?: string; retryAfter?: number };
			if (res.status === 429) {
				if (data.retryAfter) {
					cooldown = data.retryAfter;
					toast.error(m.otp_cooldown({ n: data.retryAfter }));
				} else {
					toast.error(m.load_failed());
				}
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
			step = 'otp';
			isRegistered = !!data.registered;
			cooldown = 60;
			if (data.sent) toast.success(m.otp_sent());
			else toast.warning(m.otp_failed_delivery());
		} catch {
			toast.error(m.load_failed());
		} finally {
			busy = false;
		}
	}

	async function verifyOtp(e: SubmitEvent) {
		e.preventDefault();
		if (code.replace(/\D/g, '').length !== 6 || busy) return;
		busy = true;
		try {
			const res = await fetch('/api/auth/wa/verify', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ phone: phone.trim(), code: code.trim(), name: name.trim() || undefined })
			});
			const data = (await res.json().catch(() => ({}))) as { user?: User; message?: string };
			if (!res.ok || !data.user) {
				const msg = data.message;
				if (msg === 'otp_expired') toast.error(m.otp_expired());
				else toast.error(m.otp_invalid());
				return;
			}
			saveHistory({
				phone: data.user.phone ?? phone.trim(),
				name: data.user.name && data.user.name !== (data.user.phone ?? phone.trim()) ? data.user.name : name.trim() || undefined
			});
			auth.completeSession(data.user);
			auth.waDialogOpen = false;
		} catch {
			toast.error(m.load_failed());
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open={auth.waDialogOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.wa_login_title()}</Dialog.Title>
			<Dialog.Description>{m.wa_login_desc()}</Dialog.Description>
		</Dialog.Header>
		{#if step === 'phone'}
			<form onsubmit={requestOtp} class="space-y-4">
				{#if history.length}
					<div class="space-y-1.5">
						<p class="text-xs text-muted-foreground">{m.wa_recent_numbers()}</p>
						<div class="flex flex-wrap gap-1.5">
							{#each history as item (item.phone)}
								<div class="inline-flex items-center rounded-md border bg-muted/40">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										class="h-7 px-2.5 text-xs font-normal"
										disabled={busy}
										onclick={() => pickRecent(item)}
									>
										{item.name ? `${item.name} · ${item.phone}` : item.phone}
									</Button>
									<button
										type="button"
										class="px-1.5 text-muted-foreground hover:text-foreground"
										aria-label={m.remove()}
										onclick={() => removeHistory(item.phone)}
									>
										<X class="size-3" />
									</button>
								</div>
							{/each}
						</div>
					</div>
				{/if}
				<Field.Field>
					<Field.Label for="wa-phone">{m.phone()}</Field.Label>
					<Input
						id="wa-phone"
						type="tel"
						inputmode="tel"
						autocomplete="tel"
						placeholder={m.otp_phone_ph()}
						bind:value={phone}
						required
					/>
				</Field.Field>
				<Dialog.Footer>
					<Button type="submit" disabled={busy || !phone.trim()}>
						{#if busy}<Spinner />{/if}{m.otp_send()}
					</Button>
				</Dialog.Footer>
			</form>
		{:else}
			<form onsubmit={verifyOtp} class="space-y-4">
				{#if !isRegistered}
					<Field.Field>
						<Field.Label for="wa-name">{m.otp_name_opt()}</Field.Label>
						<Input id="wa-name" autocomplete="name" placeholder={m.otp_name_ph()} bind:value={name} />
					</Field.Field>
				{/if}
				<Field.Field>
					<Field.Label for="wa-code">{m.otp_code()}</Field.Label>
					<Input
						id="wa-code"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength={6}
						placeholder="123456"
						bind:value={code}
						required
					/>
				</Field.Field>
				<Dialog.Footer class="flex-wrap justify-between gap-2">
					<Button type="button" variant="outline" disabled={busy || cooldown > 0} onclick={() => requestOtp()}>
						{cooldown > 0 ? m.otp_resend({ n: cooldown }) : m.otp_send()}
					</Button>
					<Button type="submit" disabled={busy || code.replace(/\D/g, '').length !== 6}>
						{#if busy}<Spinner />{/if}{m.otp_verify()}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
