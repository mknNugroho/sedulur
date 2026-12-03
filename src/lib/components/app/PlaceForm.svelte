<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { untrack } from 'svelte';
	import MapPicker from './MapPicker.svelte';
	import PhotoUpload from './PhotoUpload.svelte';
	import PlacePhotos from './PlacePhotos.svelte';
	import type { AdminArea, Media, Place } from '#lib/model/types.js';
	import { newId, upsert } from '#lib/db/plan.js';
	import { mutate } from '#lib/stores/tree.svelte.js';
	import { reverseGeocode, type GeoResult } from '#lib/geo/geo.js';
	import { PLACE_KINDS, placeKindLabel } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		open = $bindable(false),
		place,
		initial,
		onsaved
	}: { open?: boolean; place?: Place; initial?: Partial<Place>; onsaved?: (p: Place) => void } = $props();

	const ADMIN_KEYS = ['village', 'district', 'regency', 'province', 'country'] as const;

	let draft = $state<Place & { adminArea: AdminArea }>({ id: '', name: '', kind: 'other', adminArea: {} });
	let latText = $state('');
	let lngText = $state('');
	let pendingPhotos = $state<Media[]>([]);
	let resolving = $state(false);
	let saving = $state(false);
	let addressTouched = false;
	let nameTouched = false;
	let reverseSeq = 0;

	function syncCoordTexts() {
		latText = draft.lat !== undefined ? String(draft.lat) : '';
		lngText = draft.lng !== undefined ? String(draft.lng) : '';
	}

	function handleLatInput(val: string) {
		const match = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
		if (match) {
			const la = Number(match[1]);
			const ln = Number(match[2]);
			if (Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180) {
				latText = match[1];
				lngText = match[2];
				draft.lat = la;
				draft.lng = ln;
				void fromPin(false);
				return;
			}
		}
		latText = val;
		const trimmed = val.trim();
		if (!trimmed) {
			draft.lat = undefined;
			return;
		}
		const n = Number(trimmed);
		if (Number.isFinite(n) && n >= -90 && n <= 90) {
			draft.lat = n;
			if (draft.lng !== undefined) void fromPin(false);
		}
	}

	function handleLngInput(val: string) {
		lngText = val;
		const trimmed = val.trim();
		if (!trimmed) {
			draft.lng = undefined;
			return;
		}
		const n = Number(trimmed);
		if (Number.isFinite(n) && n >= -180 && n <= 180) {
			draft.lng = n;
			if (draft.lat !== undefined) void fromPin(false);
		}
	}

	function reset() {
		const base: Place = place ? ($state.snapshot(place) as Place) : { id: newId(), name: '', kind: 'other', ...($state.snapshot(initial) as Partial<Place>) };
		draft = { ...base, adminArea: { ...(base.adminArea ?? {}) } };
		syncCoordTexts();
		pendingPhotos = [];
		addressTouched = !!draft.address;
		nameTouched = !!draft.name;
	}

	// Only `open` may trigger a reset; reading draft here would loop forever.
	$effect(() => {
		if (open) untrack(reset);
	});

	function apply(r: GeoResult, force: boolean) {
		if (force || !addressTouched || !draft.address) {
			draft.address = r.label;
			addressTouched = false;
		}
		for (const k of ADMIN_KEYS) if (force || !draft.adminArea[k]) draft.adminArea[k] = r.adminArea[k];
		if (!nameTouched || !draft.name) draft.name = r.name || r.adminArea.village || '';
	}

	async function fromPin(force = false) {
		if (draft.lat === undefined || draft.lng === undefined) return;
		const seq = ++reverseSeq;
		resolving = true;
		const r = await reverseGeocode(draft.lat, draft.lng);
		if (seq !== reverseSeq) return;
		resolving = false;
		if (r) apply(r, force);
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!draft.name.trim() || saving) return;
		saving = true;
		const next = $state.snapshot(draft) as Place;
		next.name = next.name.trim();
		next.address = next.address?.trim() || undefined;
		next.note = next.note?.trim() || undefined;
		const area = Object.fromEntries(Object.entries(next.adminArea ?? {}).filter(([, v]) => v?.trim()));
		if (Object.keys(area).length) next.adminArea = area;
		else delete next.adminArea;
		const changes = [upsert('place', place, next), ...pendingPhotos.map((ph) => upsert('media', undefined, ph))];
		const ok = await mutate(changes, { message: m.place_saved() });
		saving = false;
		if (ok) {
			open = false;
			onsaved?.(next);
		}
	}

	const areaSummary = $derived(ADMIN_KEYS.slice(0, 4).map((k) => draft.adminArea[k]).filter(Boolean).join(', '));
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="min-w-0 sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>{place ? m.edit_place() : m.new_place()}</Dialog.Title>
			<Dialog.Description>{m.place_form_hint()}</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={save} class="min-w-0 space-y-4">
			{#if open}
				<MapPicker
					bind:lat={draft.lat}
					bind:lng={draft.lng}
					initialQuery={place ? '' : (initial?.name ?? '')}
					onpick={(_la, _ln, r) => {
						syncCoordTexts();
						if (r) apply(r, false);
						else void fromPin();
					}}
				/>
			{/if}

			<Field.Group class="gap-4">
				<div class="space-y-1.5">
					<div class="grid grid-cols-2 gap-3">
						<Field.Field>
							<Field.Label for="pl-lat">{m.latitude()}</Field.Label>
							<Input
								id="pl-lat"
								type="text"
								inputmode="decimal"
								value={latText}
								oninput={(e) => handleLatInput((e.currentTarget as HTMLInputElement).value)}
								placeholder="-8.309350"
								autocomplete="off"
								class="tabular-nums"
							/>
						</Field.Field>
						<Field.Field>
							<Field.Label for="pl-lng">{m.longitude()}</Field.Label>
							<Input
								id="pl-lng"
								type="text"
								inputmode="decimal"
								value={lngText}
								oninput={(e) => handleLngInput((e.currentTarget as HTMLInputElement).value)}
								placeholder="111.586208"
								autocomplete="off"
								class="tabular-nums"
							/>
						</Field.Field>
					</div>
					<p class="text-xs text-muted-foreground">{m.coords_paste_hint()}</p>
				</div>

				<Field.Field>
					<Field.Label for="pl-name">{m.place_name()}</Field.Label>
					<Input
						id="pl-name"
						bind:value={draft.name}
						oninput={() => (nameTouched = true)}
						required
						placeholder={m.place_name_ph()}
						autocapitalize="words"
						autocomplete="off"
						enterkeyhint="next"
					/>
				</Field.Field>

				<Field.Field>
					<Field.Label>{m.place_kind()}</Field.Label>
					<ToggleGroup.Root
						type="single"
						variant="outline"
						size="sm"
						spacing={1}
						class="flex-wrap justify-start"
						value={draft.kind}
						onValueChange={(v) => v && (draft.kind = v as Place['kind'])}
					>
						{#each PLACE_KINDS as k (k)}
							<ToggleGroup.Item value={k} class="rounded-full px-3 data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background">{placeKindLabel(k)}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
				</Field.Field>

				<Field.Field>
					<div class="flex items-center justify-between gap-2">
						<Field.Label for="pl-address">{m.full_address()}</Field.Label>
						{#if resolving}
							<span class="flex items-center gap-1.5 text-xs text-muted-foreground"><Spinner class="size-3" />{m.loading()}</span>
						{:else if draft.lat !== undefined}
							<Button type="button" variant="ghost" size="sm" class="h-7 px-2 text-xs" onclick={() => fromPin(true)}>
								<RefreshCw class="size-3" />
								{m.fill_from_pin()}
							</Button>
						{/if}
					</div>
					<Textarea
						id="pl-address"
						rows={2}
						bind:value={draft.address}
						oninput={() => (addressTouched = true)}
						placeholder={m.address_ph()}
						autocomplete="street-address"
						autocapitalize="words"
					/>
				</Field.Field>

				<details class="group rounded-lg border">
					<summary class="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
						<span class="font-medium">{m.area_details()}</span>
						<span class="min-w-0 flex-1 truncate text-muted-foreground">{areaSummary}</span>
						<ChevronDown class="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
					</summary>
					<div class="grid grid-cols-1 gap-3 border-t p-3 sm:grid-cols-2">
						<Field.Field>
							<Field.Label for="pl-village">{m.village()}</Field.Label>
							<Input id="pl-village" bind:value={draft.adminArea.village} autocapitalize="words" autocomplete="off" />
						</Field.Field>
						<Field.Field>
							<Field.Label for="pl-district">{m.district()}</Field.Label>
							<Input id="pl-district" bind:value={draft.adminArea.district} autocapitalize="words" autocomplete="off" />
						</Field.Field>
						<Field.Field>
							<Field.Label for="pl-regency">{m.regency()}</Field.Label>
							<Input id="pl-regency" bind:value={draft.adminArea.regency} autocapitalize="words" autocomplete="off" />
						</Field.Field>
						<Field.Field>
							<Field.Label for="pl-province">{m.province()}</Field.Label>
							<Input id="pl-province" bind:value={draft.adminArea.province} autocapitalize="words" autocomplete="off" />
						</Field.Field>
					</div>
				</details>

				<Field.Field>
					<Field.Label for="pl-note">{m.note()}</Field.Label>
					<Textarea id="pl-note" rows={2} bind:value={draft.note} placeholder={m.place_note_ph()} />
				</Field.Field>

				{#if draft.id}
					<Field.Field>
						<div class="flex items-center justify-between gap-2">
							<div>
								<Field.Label>{m.place_photos()}</Field.Label>
								<p class="text-xs text-muted-foreground">{m.place_photos_hint()}</p>
							</div>
							<PhotoUpload
								placeId={draft.id}
								onpending={place ? undefined : (media) => (pendingPhotos = [...pendingPhotos, media])}
							/>
						</div>
						<PlacePhotos
							placeId={draft.id}
							editable
							extraPhotos={pendingPhotos}
							onremoveExtra={(id) => (pendingPhotos = pendingPhotos.filter((x) => x.id !== id))}
						/>
					</Field.Field>
				{/if}
			</Field.Group>

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>{m.cancel()}</Button>
				<Button type="submit" disabled={saving || !draft.name.trim()}>{m.save()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
