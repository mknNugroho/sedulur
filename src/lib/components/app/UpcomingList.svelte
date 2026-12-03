<script lang="ts">
	import * as Item from '#lib/components/ui/item/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import type { Upcoming } from '#lib/calendar/upcoming.js';
	import { SELAMATAN, formatHijri, formatJavanese } from '#lib/calendar/calendar.js';
	import { fullName } from '#lib/model/names.js';
	import { current } from '#lib/stores/tree.svelte.js';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { loc } from '#lib/i18n.js';
	import PersonAvatar from './PersonAvatar.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let { items }: { items: Upcoming[] } = $props();

	const fmt = $derived(new Intl.DateTimeFormat(loc(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));

	function title(u: Upcoming): string {
		switch (u.kind) {
			case 'birthday':
				return u.years ? m.up_birthday_n({ n: u.years }) : m.up_birthday();
			case 'weton':
				return m.up_weton({ weton: u.detail ?? '' });
			case 'haul':
				return m.up_haul();
			case 'death-anniversary':
				return m.up_death_anniv();
			case 'selamatan': {
				const s = SELAMATAN.find((x) => x.key === u.detail);
				return s ? s[loc()] : u.detail === 'pendhak1' ? 'Mendhak pisan' : u.detail === 'pendhak2' ? 'Mendhak pindho' : '';
			}
		}
	}

	function when(n: number) {
		return n === 0 ? m.today() : n === 1 ? m.tomorrow() : m.in_days({ n });
	}
</script>

<Item.Group class="gap-1.5">
	{#each items as u, i (u.person.id + u.kind + i)}
		<Item.Root size="sm" variant="outline" class="items-start sm:items-center">
			{#snippet child({ props })}
				<a href={`/t/${current.id}/p/${u.person.id}`} {...props}>
					<Item.Media><PersonAvatar person={u.person} class="size-9" /></Item.Media>
					<Item.Content class="min-w-0">
						<div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
							<Item.Title class="truncate">{fullName(u.person)}</Item.Title>
							<Badge variant={u.inDays <= 1 ? 'default' : 'secondary'} class="shrink-0">{when(u.inDays)}</Badge>
						</div>
						<Item.Description class="line-clamp-2 text-pretty">
							<span class="font-medium text-foreground/80">{title(u)}</span> · {fmt.format(u.date)}
							{#if settings.showHijri && (u.kind === 'haul' || u.kind === 'selamatan')} · {formatHijri(u.date, loc())}{/if}
							{#if settings.showJavanese && u.kind !== 'weton'} · {formatJavanese(u.date, loc()).split(',')[0]}{/if}
						</Item.Description>
					</Item.Content>
				</a>
			{/snippet}
		</Item.Root>
	{/each}
</Item.Group>
