<script lang="ts">
	import 'family-chart/styles/family-chart.css';
	import { onMount } from 'svelte';
	import * as d3 from 'd3';
	import { Button } from '#lib/components/ui/button/index.js';
	import Plus from '@lucide/svelte/icons/plus';
	import Minus from '@lucide/svelte/icons/minus';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import type { Graph } from '#lib/model/graph.js';
	import { fullName, initials } from '#lib/model/names.js';
	import { deceasedLabel, lifeSpan } from '#lib/format.js';
	import type { CardSubtitleMode } from '#lib/stores/settings.svelte.js';
	import type { Person } from '#lib/model/types.js';
	import { mediaUrl } from '#lib/sync/media.js';
	import { mode } from 'mode-watcher';
	import { m } from '#lib/paraglide/messages.js';

	let {
		treeId,
		homeId,
		graph,
		mainId,
		orientation = 'vertical',
		onselect,
		ancestry = 3,
		progeny = 3,
		highlightIds = [],
		subtitleMode = 'auto'
	}: {
		treeId?: string;
		homeId?: string;
		graph: Graph;
		mainId: string;
		orientation?: 'vertical' | 'horizontal';
		onselect?: (id: string) => void;
		ancestry?: number;
		progeny?: number;
		highlightIds?: string[];
		subtitleMode?: CardSubtitleMode;
	} = $props();

	let el: HTMLDivElement;
	type ChartLike = {
		store?: { getTree?: () => { data?: Array<{ data: { id: string } }>; dim?: { width: number; height: number; x_off: number; y_off: number } } };
		setTransitionTime(ms: number): ChartLike;
		setCardXSpacing(n: number): ChartLike;
		setCardYSpacing(n: number): ChartLike;
		setOrientationVertical(): ChartLike;
		setOrientationHorizontal(): ChartLike;
		updateData(d: unknown): ChartLike;
		updateMainId(id: string): ChartLike;
		updateTree(p?: object): ChartLike;
		setAncestryDepth(n: number): ChartLike;
		setProgenyDepth(n: number): ChartLike;
		setShowSiblingsOfMain?(b: boolean): ChartLike;
	};
	let chart: ChartLike | null = null;
	let photoUrls = $state<Record<string, string>>({});

	const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

	function shortPlace(g: Graph, placeId: string | undefined): string {
		if (!placeId) return '';
		const pl = g.places.get(placeId);
		return pl ? pl.adminArea?.regency || pl.name || '' : '';
	}

	function cardSubtitle(g: Graph, p: Person): string {
		if (subtitleMode === 'none') return '';
		if (subtitleMode === 'domicile') return p.domicile || '';
		if (subtitleMode === 'birthplace') return shortPlace(g, p.birth?.placeId);
		return p.domicile || shortPlace(g, p.birth?.placeId);
	}

	function toData(g: Graph) {
		const parents = new Map<string, string[]>();
		const children = new Map<string, string[]>();
		const spouses = new Map<string, string[]>();
		const push = (map: Map<string, string[]>, k: string, v: string) => {
			const list = map.get(k) ?? map.set(k, []).get(k)!;
			if (!list.includes(v)) list.push(v);
		};
		for (const f of g.families.values()) {
			const ps = f.partnerIds.filter((p) => g.persons.has(p));
			for (const a of ps) for (const b of ps) if (a !== b) push(spouses, a, b);
			for (const c of f.children) {
				if (!g.persons.has(c.personId)) continue;
				for (const p of ps) {
					push(parents, c.personId, p);
					push(children, p, c.personId);
				}
			}
		}
		return [...g.persons.values()].map((p) => ({
			id: p.id,
			data: {
				gender: p.sex === 'F' ? 'F' : 'M',
				sex: p.sex,
				name: fullName(p),
				nickname: p.nickname?.[0] ?? '',
				initials: initials(p),
				years: lifeSpan(p),
				place: cardSubtitle(g, p),
				living: p.living,
				isHome: p.id === homeId
			},
			rels: { parents: (parents.get(p.id) ?? []).slice(0, 2), spouses: spouses.get(p.id) ?? [], children: children.get(p.id) ?? [] }
		}));
	}

	type CardDatum = {
		data: { id: string; data: Record<string, unknown>; rels?: { parents?: string[]; spouses?: string[]; children?: string[] } };
		all_rels_displayed?: boolean;
	};

	const highlightSet = $derived(new Set(highlightIds));

	function cardHtml(d: CardDatum) {
		const dd = d.data.data;
		const id = d.data.id;
		const tone = dd.sex === 'F' ? 'sd-f' : dd.sex === 'M' ? 'sd-m' : 'sd-u';
		const main = id === mainId ? ' sd-main' : '';
		const dead = dd.living ? '' : ' sd-dead';
		const onPath = highlightSet.has(id) ? ' sd-path' : '';
		const photo = photoUrls[id];
		const avatar = photo
			? `<span class="sd-avatar"><img src="${esc(photo)}" alt="" class="sd-avatar-img" /></span>`
			: `<span class="sd-avatar">${esc(String(dd.initials || '?'))}</span>`;

		const rendered = chart?.store?.getTree?.()?.data;
		let hiddenCount = 0;
		if (rendered?.length && d.data.rels) {
			const visible = new Set(rendered.map((n) => n.data.id));
			const all = new Set([...(d.data.rels.parents ?? []), ...(d.data.rels.spouses ?? []), ...(d.data.rels.children ?? [])].filter(Boolean));
			for (const rid of all) if (!visible.has(rid)) hiddenCount++;
		} else if (d.all_rels_displayed === false) {
			hiddenCount = 1;
		}

		const pills: string[] = [];
		if (hiddenCount > 0) pills.push(`<span class="sd-more" title="${esc(m.tree_hidden_rels({ n: hiddenCount }))}">+${hiddenCount}</span>`);
		if (!dd.living) pills.push(`<span class="sd-badge">${esc(deceasedLabel(dd.sex as Person['sex']))}</span>`);

		const metaParts = [dd.years ? String(dd.years) : '', dd.nickname ? `“${String(dd.nickname)}”` : ''].filter(Boolean);
		const metaHtml = metaParts.length ? `<div class="sd-years">${esc(metaParts.join(' · '))}</div>` : '';
		const placeHtml = dd.place ? `<div class="sd-place">${esc(String(dd.place))}</div>` : '';

		return `<div class="sd-card ${tone}${main}${dead}${onPath}" data-id="${esc(id)}">
			${avatar}
			<div class="sd-body">
				<div class="sd-top">
					<div class="sd-name">${esc(String(dd.name || '?'))}</div>
					${pills.length ? `<div class="sd-pills">${pills.join('')}</div>` : ''}
				</div>
				${metaHtml}
				${placeHtml}
			</div>
		</div>`;
	}

	function applyOrientation(c: ChartLike, orient: 'vertical' | 'horizontal') {
		if (orient === 'horizontal') {
			c.setOrientationHorizontal().setCardXSpacing(274).setCardYSpacing(104);
		} else {
			c.setOrientationVertical().setCardXSpacing(252).setCardYSpacing(132);
		}
	}

	function zoomBy(factor: number) {
		const canvas = el?.querySelector('#f3Canvas') as (HTMLDivElement & { __zoomObj?: d3.ZoomBehavior<Element, unknown> }) | null;
		if (!canvas?.__zoomObj) return;
		d3.select<Element, unknown>(canvas).transition().duration(180).call(canvas.__zoomObj.scaleBy, factor);
	}

	function fitView() {
		chart?.updateTree({ tree_position: 'fit' });
	}

	export function fitSync(forPrint = false) {
		const canvas = el?.querySelector('#f3Canvas') as (HTMLDivElement & { __zoomObj?: d3.ZoomBehavior<Element, unknown> }) | null;
		const svg = el?.querySelector('svg.main_svg');
		const treeDim = chart?.store?.getTree?.()?.dim;
		if (!canvas?.__zoomObj || !svg || !treeDim) return;
		const svgDim = svg.getBoundingClientRect();
		const boxW = forPrint ? 940 : svgDim.width;
		const boxH = forPrint ? 610 : svgDim.height;
		if (!boxW || !boxH || !treeDim.width || !treeDim.height) return;
		let k = Math.min((boxW * 0.94) / treeDim.width, (boxH * 0.94) / treeDim.height);
		if (k > 1) k = 1;
		const x = treeDim.x_off + (boxW - treeDim.width * k) / k / 2;
		const y = treeDim.y_off + (boxH - treeDim.height * k) / k / 2;
		d3.select<Element, unknown>(canvas).call(canvas.__zoomObj.transform, d3.zoomIdentity.scale(k).translate(x, y));
	}

	$effect(() => {
		const tid = treeId;
		const g = graph;
		if (!tid) {
			photoUrls = {};
			return;
		}
		let canceled = false;
		const targets = [...g.persons.values()]
			.map((p) => [p.id, p.photoMediaId ? g.media.get(p.photoMediaId) : undefined] as const)
			.filter((pair): pair is [string, NonNullable<(typeof pair)[1]>] => !!pair[1]);
		if (!targets.length) {
			photoUrls = {};
			return;
		}
		void Promise.all(targets.map(async ([pid, media]) => [pid, await mediaUrl(tid, media, 'thumb')] as const)).then((entries) => {
			if (canceled) return;
			const next: Record<string, string> = {};
			for (const [pid, url] of entries) if (url) next[pid] = url;
			photoUrls = next;
		});
		return () => {
			canceled = true;
		};
	});

	onMount(() => {
		let disposed = false;
		const printQuery = window.matchMedia('print');
		const onBeforePrint = () => fitSync(true);
		const onAfterPrint = () => fitView();
		const onPrintMedia = (e: MediaQueryListEvent) => {
			if (e.matches) fitSync(true);
			else fitView();
		};
		window.addEventListener('beforeprint', onBeforePrint);
		window.addEventListener('afterprint', onAfterPrint);
		printQuery.addEventListener('change', onPrintMedia);
		void import('family-chart').then((f3) => {
			if (disposed) return;
			const c = f3.createChart(el, toData(graph) as never)
				.setTransitionTime(0)
				.setSingleParentEmptyCard(false)
				.setShowSiblingsOfMain(true)
				.setAncestryDepth(ancestry)
				.setProgenyDepth(progeny);
			const card = c.setCardHtml();
			card.setCardDim({ w: 224, h: 74 });
			card.setCardInnerHtmlCreator(cardHtml as never);
			card.setOnCardClick((_e: MouseEvent, d: { data: { id: string } }) => onselect?.(d.data.id));
			card.setMiniTree(false);
			chart = c as unknown as ChartLike;
			applyOrientation(chart, orientation);
			chart.updateMainId(mainId);
			chart.updateTree({ initial: true, tree_position: 'fit' });
			chart.setTransitionTime(300);
		});
		return () => {
			disposed = true;
			window.removeEventListener('beforeprint', onBeforePrint);
			window.removeEventListener('afterprint', onAfterPrint);
			printQuery.removeEventListener('change', onPrintMedia);
			chart = null;
			el.innerHTML = '';
		};
	});

	function paintHighlightedLinks(hi: Set<string>) {
		if (!el) return;
		d3.select(el)
			.selectAll<SVGPathElement, Record<string, unknown>>('path.link')
			.classed('sd-link-path', (d) => {
				if (!hi.size || !d) return false;
				const src = (d.source as { data?: { id?: string }; id?: string } | undefined)?.data?.id ?? (d.source as { id?: string } | undefined)?.id;
				const tgt = (d.target as { data?: { id?: string }; id?: string } | undefined)?.data?.id ?? (d.target as { id?: string } | undefined)?.id;
				if (src && tgt) return hi.has(src) && hi.has(tgt);
				if (typeof d.id === 'string') {
					let hits = 0;
					for (const id of hi) {
						if (d.id.includes(id)) hits++;
						if (hits >= 2) return true;
					}
				}
				return false;
			});
	}

	let lastMain = '';
	let lastOrient: 'vertical' | 'horizontal' | '' = '';
	let lastSize = -1;
	$effect(() => {
		const data = toData(graph);
		const id = mainId;
		const depthA = ancestry;
		const depthP = progeny;
		const orient = orientation;
		const _photos = photoUrls;
		const _subMode = subtitleMode;
		const hi = highlightSet;
		if (!chart) return;
		chart.setShowSiblingsOfMain?.(depthA > 0);
		chart.setAncestryDepth(depthA).setProgenyDepth(depthP);
		applyOrientation(chart, orient);
		chart.updateData(data);
		if (graph.persons.has(id)) chart.updateMainId(id);
		const pos =
			(lastOrient && lastOrient !== orient) || (lastSize !== -1 && lastSize !== data.length)
				? 'fit'
				: lastMain !== id
					? 'main_to_middle'
					: 'inherit';
		try {
			chart.updateTree({ tree_position: pos });
		} catch {
			chart.updateTree({ initial: true, tree_position: 'fit' });
		}
		lastMain = id;
		lastOrient = orient;
		lastSize = data.length;

		paintHighlightedLinks(hi);
		const t = setTimeout(() => paintHighlightedLinks(hi), 350);
		return () => clearTimeout(t);
	});
</script>

<div class="relative h-full w-full">
	<div bind:this={el} class="f3 sd-tree h-full w-full" class:sd-dark={mode.current === 'dark'}></div>
	<div class="absolute right-3 bottom-3 z-10 flex flex-col gap-1.5 print:hidden">
		<Button size="icon" variant="secondary" class="shadow-md" aria-label={m.zoom_in()} title={m.zoom_in()} onclick={() => zoomBy(1.25)}><Plus /></Button>
		<Button size="icon" variant="secondary" class="shadow-md" aria-label={m.zoom_out()} title={m.zoom_out()} onclick={() => zoomBy(0.8)}><Minus /></Button>
		<Button size="icon" variant="secondary" class="shadow-md" aria-label={m.fit_screen()} title={m.fit_screen()} onclick={fitView}><Maximize2 /></Button>
	</div>
</div>

<style>
	.sd-tree {
		--background-color: transparent;
		--text-color: var(--foreground);
		background: radial-gradient(circle at 1px 1px, color-mix(in oklch, var(--foreground) 12%, transparent) 1px, transparent 0) 0 0 / 22px 22px;
		color: var(--foreground);
	}
	.sd-tree :global(.sd-card) {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 224px;
		height: 74px;
		box-sizing: border-box;
		padding: 9px 11px;
		border-radius: 14px;
		border: 1px solid var(--border);
		background: var(--card);
		color: var(--card-foreground);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);
		cursor: pointer;
		font-family: inherit;
		transition: border-color 150ms ease, box-shadow 150ms ease;
	}
	.sd-tree :global(.sd-card:hover) {
		border-color: color-mix(in oklch, var(--foreground) 32%, var(--border));
	}
	.sd-tree :global(.sd-avatar) {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		flex-shrink: 0;
		overflow: hidden;
		border-radius: 9999px;
		font-size: 12px;
		font-weight: 600;
		background: var(--muted);
		color: var(--muted-foreground);
	}
	.sd-tree :global(.sd-avatar-img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.sd-tree :global(.sd-card.sd-m .sd-avatar) {
		background: oklch(0.95 0.03 230);
		color: oklch(0.32 0.08 235);
		box-shadow: inset 0 0 0 1.5px oklch(0.68 0.12 235 / 0.45);
	}
	.sd-tree :global(.sd-card.sd-f .sd-avatar) {
		background: oklch(0.95 0.035 12);
		color: oklch(0.36 0.1 10);
		box-shadow: inset 0 0 0 1.5px oklch(0.7 0.13 10 / 0.45);
	}
	.sd-tree.sd-dark :global(.sd-card.sd-m .sd-avatar) {
		background: oklch(0.28 0.06 235);
		color: oklch(0.92 0.03 230);
		box-shadow: inset 0 0 0 1.5px oklch(0.68 0.12 235 / 0.55);
	}
	.sd-tree.sd-dark :global(.sd-card.sd-f .sd-avatar) {
		background: oklch(0.29 0.07 10);
		color: oklch(0.93 0.03 10);
		box-shadow: inset 0 0 0 1.5px oklch(0.7 0.13 10 / 0.55);
	}
	.sd-tree :global(.sd-body) {
		min-width: 0;
		flex: 1;
	}
	.sd-tree :global(.sd-top) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 5px;
	}
	.sd-tree :global(.sd-pills) {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		flex-shrink: 0;
	}
	.sd-tree :global(.sd-badge),
	.sd-tree :global(.sd-more) {
		flex-shrink: 0;
		font-size: 10px;
		font-weight: 500;
		line-height: 1.45;
		padding: 0 5px;
		border-radius: 5px;
		border: 1px solid var(--border);
		color: var(--muted-foreground);
	}
	.sd-tree :global(.sd-more) {
		background: color-mix(in oklch, var(--primary) 10%, transparent);
		border-color: color-mix(in oklch, var(--primary) 30%, var(--border));
		color: var(--foreground);
	}
	.sd-tree :global(.sd-card.sd-main) {
		border-color: var(--primary);
		box-shadow: 0 0 0 1.5px var(--primary), 0 8px 20px -6px rgb(0 0 0 / 0.25);
	}
	.sd-tree :global(.sd-card.sd-path) {
		border-color: #f59e0b;
		box-shadow: 0 0 0 2px #f59e0b, 0 0 18px -2px rgb(245 158 11 / 0.55);
	}
	.sd-tree :global(.sd-card.sd-dead) {
		background: color-mix(in oklch, var(--card) 86%, var(--muted));
	}
	.sd-tree :global(.sd-name) {
		min-width: 0;
		font-weight: 600;
		font-size: 13px;
		line-height: 1.25;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sd-tree :global(.sd-years),
	.sd-tree :global(.sd-place) {
		font-size: 11px;
		line-height: 1.3;
		color: var(--muted-foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		margin-top: 2px;
	}
	.sd-tree :global(.link) {
		stroke: color-mix(in oklch, var(--foreground) 35%, transparent);
	}
	.sd-tree :global(path.link.sd-link-path) {
		stroke: #f59e0b !important;
		stroke-width: 4px !important;
		stroke-opacity: 1 !important;
		filter: drop-shadow(0 0 6px rgb(245 158 11 / 0.75));
	}
	@media print {
		.sd-tree {
			width: 940px !important;
			height: 610px !important;
			margin: 0 auto !important;
			background: #ffffff !important;
			color: #09090b !important;
		}
		.sd-tree :global(#f3Canvas) {
			background: #ffffff !important;
		}
		.sd-tree :global(.sd-card) {
			background: #ffffff !important;
			color: #09090b !important;
			border-color: #d4d4d8 !important;
			box-shadow: none !important;
			-webkit-print-color-adjust: exact;
			print-color-adjust: exact;
		}
		.sd-tree :global(.sd-card.sd-dead) {
			background: #f4f4f5 !important;
		}
		.sd-tree :global(.sd-card.sd-main) {
			border-color: #18181b !important;
			box-shadow: 0 0 0 1.5px #18181b !important;
		}
		.sd-tree :global(.sd-card.sd-m .sd-avatar) {
			background: #e0f2fe !important;
			color: #0c4a6e !important;
			box-shadow: inset 0 0 0 1px #7dd3fc !important;
		}
		.sd-tree :global(.sd-card.sd-f .sd-avatar) {
			background: #ffe4e6 !important;
			color: #881337 !important;
			box-shadow: inset 0 0 0 1px #fda4af !important;
		}
		.sd-tree :global(.sd-years),
		.sd-tree :global(.sd-place),
		.sd-tree :global(.sd-badge) {
			color: #52525b !important;
			border-color: #d4d4d8 !important;
		}
		.sd-tree :global(.sd-more) {
			background: #f4f4f5 !important;
			color: #18181b !important;
			border-color: #a1a1aa !important;
		}
		.sd-tree :global(.link) {
			stroke: #71717a !important;
			stroke-width: 1.5px !important;
		}
	}
</style>
