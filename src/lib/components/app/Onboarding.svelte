<script lang="ts">
	import { goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import { ulid } from 'ulid';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import TreeDeciduous from '@lucide/svelte/icons/tree-deciduous';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import LogIn from '@lucide/svelte/icons/log-in';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Check from '@lucide/svelte/icons/check';
	import { db } from '#lib/db/db.js';
	import { commit } from '#lib/db/ops.js';
	import { newPerson, upsert } from '#lib/db/plan.js';
	import { createDemoTree } from '#lib/demo/demo.js';
	import type { Person, Tree } from '#lib/model/types.js';
	import { auth } from '#lib/stores/auth.svelte.js';
	import { onboarding } from '#lib/stores/onboarding.svelte.js';
	import { appLocale } from '#lib/stores/locale.svelte.js';
	import { createRemoteTree } from '#lib/sync/engine.js';
	import { m } from '#lib/paraglide/messages.js';

	const stepNo = $derived(onboarding.step === 'lang' ? 1 : onboarding.step === 'start' ? 2 : 3);
	let busy = $state<'demo' | 'self' | null>(null);

	function chooseLanguage(lang: 'id' | 'en') {
		appLocale.set(lang);
		onboarding.go('start');
	}

	async function openDemo() {
		busy = 'demo';
		try {
			const t = await createDemoTree(m.demo_tree_name());
			onboarding.finish();
			await goto(`/t/${t.id}`);
		} catch (err) {
			toast.error(m.demo_failed());
			console.error(err);
		} finally {
			busy = null;
		}
	}

	let givenName = $state('');
	let surname = $state('');
	let sex = $state<Person['sex']>('U');
	let treeName = $state('');
	let treeNameTouched = $state(false);
	const suggestedTreeName = $derived(
		m.ob_tree_default({ name: surname.trim() || givenName.trim() })
	);
	$effect(() => {
		if (!treeNameTouched) treeName = givenName.trim() ? suggestedTreeName : '';
	});

	async function createOwn(e: SubmitEvent) {
		e.preventDefault();
		if (!givenName.trim()) return;
		busy = 'self';
		try {
			const me = newPerson({
				givenName: givenName.trim(),
				surname: surname.trim() || undefined,
				sex
			});
			let tree: Tree = {
				id: ulid(),
				name: treeName.trim() || suggestedTreeName,
				role: 'local',
				homePersonId: me.id,
				createdAt: Date.now(),
				lastOpenedAt: Date.now()
			};
			if (auth.status === 'signed-in') tree = await createRemoteTree(tree, auth.user?.email);
			else await db.trees.put(tree);
			await commit(tree.id, [upsert('person', undefined, me)]);
			if (tree.homePersonId !== me.id) await db.trees.update(tree.id, { homePersonId: me.id });
			onboarding.finish();
			await goto(`/t/${tree.id}/p/${me.id}`);
		} catch (err) {
			toast.error(m.create_tree_failed());
			console.error(err);
		} finally {
			busy = null;
		}
	}
</script>

<div
	class="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
	data-onboarding={onboarding.step}
>
	<div class="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-4">
		<div class="flex h-10 items-center justify-between">
			{#if onboarding.step === 'self'}
				<Button variant="ghost" size="sm" class="-ml-2" onclick={() => onboarding.go('start')}>
					<ArrowLeft />{m.ob_back()}
				</Button>
			{:else}
				<span class="flex items-center gap-2 font-semibold">
					<TreeDeciduous class="size-5" />Sedulur
				</span>
			{/if}
			<Button
				variant="ghost"
				size="sm"
				class="-mr-2 text-muted-foreground"
				onclick={() => onboarding.finish()}
			>
				{m.ob_skip()}
			</Button>
		</div>

		<div class="mt-3 flex items-center gap-1.5" aria-label={m.ob_step({ n: stepNo })}>
			{#each [1, 2, 3] as n (n)}
				<span
					class="h-1.5 rounded-full transition-all duration-300 {n === stepNo
						? 'w-6 bg-primary'
						: n < stepNo
							? 'w-1.5 bg-primary'
							: 'w-1.5 bg-muted-foreground/30'}"
				></span>
			{/each}
		</div>

		{#key onboarding.step}
			<section class="flex flex-1 animate-in flex-col duration-150 slide-in-from-right-3">
				{#if onboarding.step === 'lang'}
					<div class="flex flex-1 flex-col justify-center gap-6 py-8">
						<div class="space-y-2">
							<div
								class="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground"
							>
								<TreeDeciduous class="size-7" />
							</div>
							<h1 class="pt-2 text-2xl font-semibold tracking-tight text-balance">
								{m.ob_lang_title()}
							</h1>
						</div>
						<div class="grid gap-3">
							{#each [{ id: 'id', label: 'Bahasa Indonesia', sub: 'Selamat datang' }, { id: 'en', label: 'English', sub: 'Welcome' }] as const as lang (lang.id)}
								{@const on = appLocale.current === lang.id}
								<button
									type="button"
									onclick={() => chooseLanguage(lang.id)}
									class="flex items-center gap-4 rounded-2xl border-2 p-4 text-left transition-colors active:scale-[0.99] {on
										? 'border-primary bg-accent'
										: 'hover:bg-muted/50'}"
								>
									<span
										class="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold uppercase"
									>
										{lang.id}
									</span>
									<span class="flex-1">
										<span class="block font-medium">{lang.label}</span>
										<span class="block text-sm text-muted-foreground">{lang.sub}</span>
									</span>
									{#if on}<Check class="size-5 text-primary" />{/if}
								</button>
							{/each}
						</div>
						<p class="text-sm text-muted-foreground">{m.ob_lang_hint()}</p>
					</div>
				{:else if onboarding.step === 'start'}
					<div class="flex flex-1 flex-col gap-6 py-6">
						<div class="space-y-1.5">
							<p class="text-sm font-medium text-muted-foreground">{m.ob_welcome()}</p>
							<h1 class="text-2xl font-semibold tracking-tight text-balance">
								{m.ob_start_title()}
							</h1>
							<p class="text-pretty text-muted-foreground">{m.ob_start_desc()}</p>
						</div>

						<div class="rounded-2xl border bg-muted/30 p-4" aria-hidden="true">
							<div class="flex flex-col items-center gap-2 text-xs">
								<div class="flex gap-2">
									<span
										class="rounded-lg border-l-4 border-l-sky-500 bg-background px-3 py-1.5 shadow-xs"
									>
										{m.ob_vis_grand()}
									</span>
								</div>
								<span class="h-3 w-px bg-border"></span>
								<span
									class="rounded-lg border-l-4 border-l-rose-400 bg-background px-3 py-1.5 shadow-xs"
								>
									{m.ob_vis_parents()}
								</span>
								<span class="h-3 w-px bg-border"></span>
								<span
									class="rounded-lg bg-primary px-4 py-1.5 font-semibold text-primary-foreground shadow-sm ring-4 ring-primary/15"
								>
									{m.ob_vis_you()}
								</span>
							</div>
						</div>

						<div class="grid gap-3">
							{#snippet option(
								icon: typeof Sparkles,
								title: string,
								desc: string,
								onclick: () => void,
								primary = false,
								loading = false
							)}
								{@const Icon = icon}
								<button
									type="button"
									{onclick}
									disabled={!!busy}
									class="flex items-center gap-4 rounded-2xl border p-4 text-left transition-colors active:scale-[0.99] disabled:opacity-60 {primary
										? 'border-primary bg-primary text-primary-foreground'
										: 'hover:bg-muted/50'}"
								>
									<span
										class="grid size-11 shrink-0 place-items-center rounded-full {primary
											? 'bg-primary-foreground/15'
											: 'bg-muted'}"
									>
										{#if loading}<Spinner class="size-5" />{:else}<Icon class="size-5" />{/if}
									</span>
									<span class="min-w-0 flex-1">
										<span class="block font-medium">{title}</span>
										<span
											class="block text-sm {primary
												? 'text-primary-foreground/80'
												: 'text-muted-foreground'}"
										>
											{desc}
										</span>
									</span>
									<ChevronRight class="size-5 shrink-0 opacity-60" />
								</button>
							{/snippet}
							{@render option(
								UserPlus,
								m.ob_self_title(),
								m.ob_self_desc(),
								() => onboarding.go('self'),
								true
							)}
							{@render option(
								Sparkles,
								m.ob_demo_title(),
								m.ob_demo_desc(),
								openDemo,
								false,
								busy === 'demo'
							)}
							{#if auth.config.authConfigured && auth.status !== 'signed-in'}
								{@render option(LogIn, m.ob_login_title(), m.ob_login_desc(), () => {
									onboarding.finish();
									auth.login('/');
								})}
							{/if}
						</div>
					</div>
				{:else if onboarding.step === 'self'}
					<form onsubmit={createOwn} class="flex flex-1 flex-col gap-6 py-6">
						<div class="space-y-1.5">
							<h1 class="text-2xl font-semibold tracking-tight">{m.ob_self_heading()}</h1>
							<p class="text-pretty text-muted-foreground">
								{auth.status === 'signed-in' ? m.ob_self_hint_drive() : m.ob_self_hint_local()}
							</p>
						</div>
						<Field.Group>
							<div class="grid grid-cols-2 items-end gap-3">
								<Field.Field>
									<Field.Label for="ob-given">{m.given_name()}</Field.Label>
									<!-- svelte-ignore a11y_autofocus -->
									<Input
										id="ob-given"
										bind:value={givenName}
										required
										autofocus
										autocomplete="given-name"
										autocapitalize="words"
										enterkeyhint="next"
									/>
								</Field.Field>
								<Field.Field>
									<Field.Label for="ob-surname">{m.surname()}</Field.Label>
									<Input
										id="ob-surname"
										bind:value={surname}
										autocomplete="family-name"
										autocapitalize="words"
										enterkeyhint="next"
									/>
								</Field.Field>
							</div>
							<Field.Field>
								<Field.Label>{m.sex()}</Field.Label>
								<ToggleGroup.Root type="single" variant="outline" bind:value={sex} class="w-full">
									<ToggleGroup.Item value="M" class="flex-1">{m.sex_male()}</ToggleGroup.Item>
									<ToggleGroup.Item value="F" class="flex-1">{m.sex_female()}</ToggleGroup.Item>
								</ToggleGroup.Root>
							</Field.Field>
							<Field.Field>
								<Field.Label for="ob-tree">{m.tree_name()}</Field.Label>
								<Input
									id="ob-tree"
									value={treeName}
									oninput={(e) => {
										treeName = e.currentTarget.value;
										treeNameTouched = true;
									}}
									placeholder={m.tree_name_ph()}
									autocomplete="off"
									autocapitalize="words"
									enterkeyhint="done"
								/>
							</Field.Field>
						</Field.Group>
						<Button
							type="submit"
							size="lg"
							class="mt-auto w-full"
							disabled={!givenName.trim() || !!busy}
						>
							{#if busy === 'self'}<Spinner />{/if}{m.ob_create()}
						</Button>
					</form>
				{/if}
			</section>
		{/key}
	</div>
</div>
