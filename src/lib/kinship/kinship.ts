import type { Graph } from '#lib/model/graph.js';
import { ancestorsWithDepth, parentsOf, spousesOf } from '#lib/model/graph.js';
import { sortKey } from '#lib/model/fuzzy-date.js';
import type { Person } from '#lib/model/types.js';

export type Vocab = 'id' | 'jv' | 'su' | 'mn' | 'bt' | 'en';

export const VOCABS: { id: Vocab; label: string }[] = [
	{ id: 'id', label: 'Bahasa Indonesia' },
	{ id: 'jv', label: 'Jawa' },
	{ id: 'su', label: 'Sunda' },
	{ id: 'mn', label: 'Minangkabau' },
	{ id: 'bt', label: 'Batak Toba' },
	{ id: 'en', label: 'English' }
];

export type Step = { from: string; to: string; rel: 'parent' | 'child' | 'spouse' };

export type Relation =
	| { type: 'self' }
	| { type: 'none' }
	| {
			type: 'blood';
			up: number; // generations from A to the common ancestor
			down: number; // generations from B to the common ancestor
			ancestorIds: string[];
			half: boolean;
			path: Step[];
	  }
	| {
			type: 'spouse';
			path: Step[];
	  }
	| {
			type: 'affinal';
			via: 'spouse-of-relative' | 'relative-of-spouse' | 'spouse-of-relative-of-spouse';
			inner: Relation & { type: 'blood' };
			spouseId: string;
			path: Step[];
	  };

function upPath(g: Graph, from: string, to: string): string[] {
	// BFS through biological parents from `from` until `to`
	const prev = new Map<string, string>();
	const queue = [from];
	const seen = new Set([from]);
	while (queue.length) {
		const id = queue.shift()!;
		if (id === to) break;
		for (const p of parentsOf(g, id, true)) {
			if (!seen.has(p.id)) {
				seen.add(p.id);
				prev.set(p.id, id);
				queue.push(p.id);
			}
		}
	}
	const out = [to];
	let cur = to;
	while (cur !== from && prev.has(cur)) {
		cur = prev.get(cur)!;
		out.push(cur);
	}
	return out.reverse();
}

export function bloodRelation(g: Graph, aId: string, bId: string): (Relation & { type: 'blood' }) | null {
	const a = ancestorsWithDepth(g, aId);
	const b = ancestorsWithDepth(g, bId);
	let best = Infinity;
	let common: string[] = [];
	for (const [id, da] of a) {
		const db = b.get(id);
		if (db === undefined) continue;
		const score = da + db;
		if (score < best) {
			best = score;
			common = [id];
		} else if (score === best) common.push(id);
	}
	if (!common.length) return null;
	const up = a.get(common[0])!;
	const down = b.get(common[0])!;
	const top = common[0];
	const pa = upPath(g, aId, top);
	const pb = upPath(g, bId, top).reverse();
	const path: Step[] = [];
	for (let i = 0; i < pa.length - 1; i++) path.push({ from: pa[i], to: pa[i + 1], rel: 'parent' });
	for (let i = 0; i < pb.length - 1; i++) path.push({ from: pb[i], to: pb[i + 1], rel: 'child' });
	let half = false;
	if (up === 1 && down === 1) {
		const pa = parentsOf(g, aId, true).map((p) => p.id);
		const pb = parentsOf(g, bId, true).map((p) => p.id);
		half = pa.length >= 2 && pb.length >= 2 && pa.filter((id) => pb.includes(id)).length === 1;
	}
	return { type: 'blood', up, down, ancestorIds: common, half, path };
}

export function relate(g: Graph, aId: string, bId: string): Relation {
	if (aId === bId) return { type: 'self' };
	const blood = bloodRelation(g, aId, bId);
	if (blood) return blood;

	if (spousesOf(g, aId).some((s) => s.id === bId)) return { type: 'spouse', path: [{ from: aId, to: bId, rel: 'spouse' }] };

	let best: (Relation & { type: 'affinal' }) | null = null;
	const better = (r: Relation & { type: 'affinal' }) => {
		if (!best || r.inner.up + r.inner.down < best.inner.up + best.inner.down) best = r;
	};
	// B is the spouse of A's blood relative
	for (const s of spousesOf(g, bId)) {
		const inner = bloodRelation(g, aId, s.id);
		if (inner) better({ type: 'affinal', via: 'spouse-of-relative', inner, spouseId: s.id, path: [...inner.path, { from: s.id, to: bId, rel: 'spouse' }] });
	}
	// B is a blood relative of A's spouse
	for (const s of spousesOf(g, aId)) {
		const inner = bloodRelation(g, s.id, bId);
		if (inner) better({ type: 'affinal', via: 'relative-of-spouse', inner, spouseId: s.id, path: [{ from: aId, to: s.id, rel: 'spouse' }, ...inner.path] });
		for (const s2 of spousesOf(g, bId)) {
			const inner2 = bloodRelation(g, s.id, s2.id);
			if (inner2)
				better({
					type: 'affinal',
					via: 'spouse-of-relative-of-spouse',
					inner: inner2,
					spouseId: s.id,
					path: [{ from: aId, to: s.id, rel: 'spouse' }, ...inner2.path, { from: s2.id, to: bId, rel: 'spouse' }]
				});
		}
	}
	return best ?? { type: 'none' };
}

type Ctx = { g: Graph; a: Person; b: Person; vocab: Vocab };

function older(g: Graph, x: Person, y: Person): boolean | null {
	const kx = sortKey(x.birth?.date);
	const ky = sortKey(y.birth?.date);
	if (Number.isFinite(kx) && Number.isFinite(ky) && kx !== ky) return kx < ky;
	for (const f of g.familyAsChild.get(x.id) ?? []) {
		const cx = f.children.find((c) => c.personId === x.id);
		const cy = f.children.find((c) => c.personId === y.id);
		if (cx?.order !== undefined && cy?.order !== undefined && cx.order !== cy.order) return cx.order < cy.order;
	}
	return null;
}

function bySex(sex: Person['sex'], m: string, f: string, u?: string): string {
	return sex === 'M' ? m : sex === 'F' ? f : (u ?? `${m}/${f}`);
}

const ANCESTOR: Record<Vocab, (n: number, s: Person['sex']) => string> = {
	id: (n, s) => [bySex(s, 'ayah', 'ibu', 'orang tua'), bySex(s, 'kakek', 'nenek'), 'buyut', 'canggah', 'wareng', 'udeg-udeg', 'gantung siwur'][n - 1] ?? `leluhur generasi ke-${n}`,
	jv: (n, s) => [bySex(s, 'bapak', 'ibu', 'wong tuwa'), bySex(s, 'simbah kakung', 'simbah putri', 'simbah'), 'buyut', 'canggah', 'wareng', 'udheg-udheg', 'gantung siwur', 'gropak senthe', 'debog bosok', 'galih asem'][n - 1] ?? `leluhur ke-${n}`,
	su: (n, s) => [bySex(s, 'bapa', 'indung', 'kolot'), bySex(s, 'aki', 'nini'), 'uyut', 'bao', 'janggawareng', 'udeg-udeg', 'kakait siwur'][n - 1] ?? `karuhun ka-${n}`,
	mn: (n, s) => [bySex(s, 'apak', 'amak', 'urang tuo'), bySex(s, 'inyiak', 'anduang'), 'inyiak buyuik', 'piyuik'][n - 1] ?? `niniak muyang ka-${n}`,
	bt: (n, s) => [bySex(s, 'amang', 'inang', 'natua-tua'), bySex(s, 'ompung doli', 'ompung boru', 'ompung'), 'ompung mangulahi', 'ompung marhasundutan'][n - 1] ?? `ompu ni ompu (${n})`,
	en: (n, s) => {
		if (n === 1) return bySex(s, 'father', 'mother', 'parent');
		const base = bySex(s, 'grandfather', 'grandmother', 'grandparent');
		return n === 2 ? base : `${'great-'.repeat(n - 2)}${base}`;
	}
};

const DESCENDANT: Record<Vocab, (n: number, s: Person['sex']) => string> = {
	id: (n, s) => [bySex(s, 'anak laki-laki', 'anak perempuan', 'anak'), 'cucu', 'cicit', 'piut', 'anggas', 'gantung siwur'][n - 1] ?? `keturunan generasi ke-${n}`,
	jv: (n) => ['anak', 'putu', 'buyut', 'canggah', 'wareng', 'udheg-udheg', 'gantung siwur'][n - 1] ?? `turun ke-${n}`,
	su: (n) => ['anak', 'incu', 'buyut', 'bao', 'janggawareng', 'udeg-udeg', 'kakait siwur'][n - 1] ?? `turunan ka-${n}`,
	mn: (n, s) => [bySex(s, 'anak laki-laki', 'anak padusi', 'anak'), 'cucu', 'piyuik'][n - 1] ?? `katurunan ka-${n}`,
	bt: (n, s) => [bySex(s, 'anak', 'boru', 'anak/boru'), 'pahompu', 'nini', 'nono'][n - 1] ?? `pahompu (${n})`,
	en: (n, s) => {
		if (n === 1) return bySex(s, 'son', 'daughter', 'child');
		const base = bySex(s, 'grandson', 'granddaughter', 'grandchild');
		return n === 2 ? base : `${'great-'.repeat(n - 2)}${base}`;
	}
};

function siblingTerm({ g, a, b, vocab }: Ctx, half: boolean): string {
	const bOlder = older(g, b, a);
	const halfSuffix = half ? { id: ' (seayah/seibu)', jv: ' (sedulur tunggal bapak/ibu)', su: ' (dulur sabapa/saindung)', mn: ' (saayah/saibu)', bt: ' (sada ama/sada ina)', en: ' (half)' }[vocab] : '';
	let t: string;
	switch (vocab) {
		case 'id':
			t = bOlder === null ? bySex(b.sex, 'saudara laki-laki', 'saudara perempuan', 'saudara') : bOlder ? bySex(b.sex, 'kakak laki-laki', 'kakak perempuan', 'kakak') : bySex(b.sex, 'adik laki-laki', 'adik perempuan', 'adik');
			break;
		case 'jv':
			t = bOlder === null ? 'sedulur' : bOlder ? bySex(b.sex, 'kangmas', 'mbakyu', 'kakang') : bySex(b.sex, 'adhi (lanang)', 'adhi (wadon)', 'adhi');
			break;
		case 'su':
			t = bOlder === null ? 'dulur' : bOlder ? bySex(b.sex, 'akang (lanceuk)', 'teteh (lanceuk)', 'lanceuk') : 'adi';
			break;
		case 'mn':
			t = bOlder === null ? 'dunsanak' : bOlder ? bySex(b.sex, 'uda', 'uni', 'kakak') : 'adiak';
			break;
		case 'bt':
			if (a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex) t = 'ito';
			else t = bOlder === null ? 'hahaanggi' : bOlder ? 'haha' : 'anggi';
			break;
		default:
			t = bySex(b.sex, 'brother', 'sister', 'sibling');
			if (bOlder !== null) t = `${bOlder ? 'older' : 'younger'} ${t}`;
	}
	return t + halfSuffix;
}

// B is a sibling (or spouse of a sibling) of A's parent `parent`.
function uncleAuntTerm({ g, b, vocab }: Ctx, parent: Person, sibling: Person): string {
	const sibOlder = older(g, sibling, parent);
	const paternal = parent.sex === 'M';
	switch (vocab) {
		case 'id':
			return bySex(b.sex, 'paman', 'bibi', 'paman/bibi');
		case 'jv':
			if (sibOlder === null) return bySex(b.sex, 'pakdhe/paklik', 'budhe/bulik');
			return sibOlder ? bySex(b.sex, 'pakdhe', 'budhe') : bySex(b.sex, 'paklik', 'bulik');
		case 'su':
			if (sibOlder) return 'uwa';
			return bySex(b.sex, 'emang', 'bibi', 'emang/bibi');
		case 'mn':
			if (!paternal && sibling.sex === 'M' && b.id === sibling.id) return 'mamak';
			if (!paternal && sibling.sex === 'F' && b.id === sibling.id) return sibOlder ? 'mak tuo' : 'etek';
			if (paternal && b.id === sibling.id) return sibling.sex === 'F' ? 'bako (etek/mak tuo)' : sibOlder ? 'pak tuo' : 'pak etek';
			return bySex(b.sex, 'pak tuo/pak etek', 'mak tuo/etek');
		case 'bt':
			if (paternal && sibling.sex === 'M') return b.id === sibling.id ? (sibOlder === false ? 'amang uda' : 'amang tua') : sibOlder === false ? 'inang uda' : 'inang tua';
			if (paternal && sibling.sex === 'F') return b.id === sibling.id ? 'namboru' : 'amangboru';
			if (!paternal && sibling.sex === 'M') return b.id === sibling.id ? 'tulang' : 'nantulang';
			return b.id === sibling.id ? (sibOlder === false ? 'inang uda' : 'inang tua') : sibOlder === false ? 'amang uda' : 'amang tua';
		default:
			return bySex(b.sex, 'uncle', 'aunt', 'uncle/aunt');
	}
}

function nephewTerm({ a, b, vocab }: Ctx, sibling: Person): string {
	switch (vocab) {
		case 'id':
			return 'keponakan';
		case 'jv':
			return 'ponakan';
		case 'su':
			return 'alo';
		case 'mn':
			return a.sex === 'M' && sibling.sex === 'F' ? 'kamanakan' : 'anak (kamanakan)';
		case 'bt':
			if (a.sex === 'M' && sibling.sex === 'F') return 'bere';
			if (a.sex === 'F' && sibling.sex === 'M') return bySex(b.sex, 'hela (pahompu ni tulang)', 'parumaen', 'bere');
			return bySex(b.sex, 'anak', 'boru', 'anak/boru');
		default:
			return bySex(b.sex, 'nephew', 'niece', 'nephew/niece');
	}
}

function cousinTerm({ g, a, b, vocab }: Ctx, k: number, rel: Relation & { type: 'blood' }): string {
	if (vocab === 'bt' && k === 1) {
		const ap = rel.path[0] ? g.persons.get(rel.path[0].to) : undefined;
		const bp = rel.path[rel.path.length - 1] ? g.persons.get(rel.path[rel.path.length - 1].from) : undefined;
		if (ap && bp) {
			if (ap.sex === 'M' && bp.sex === 'M') return a.sex === b.sex ? (older(g, b, a) === false ? 'anggi' : 'haha') : 'ito';
			if (a.sex === 'M' && ap.sex === 'F' && bp.sex === 'M' && b.sex === 'F') return 'pariban';
			if (a.sex === 'F' && ap.sex === 'M' && bp.sex === 'F' && b.sex === 'M') return 'pariban';
			if (a.sex === 'M' && b.sex === 'M') return 'lae';
			if (a.sex === 'F' && b.sex === 'F') return 'eda';
		}
		return 'pariban/lae';
	}
	const ord = { id: ['sepupu', 'sepupu dua kali', 'sepupu tiga kali'], jv: ['sedulur misan', 'sedulur mindho', 'sedulur mentelu'], su: ['dulur misan', 'dulur mindo', 'dulur mentelu'], mn: ['sapupu', 'sapupu duo kali', 'sapupu tigo kali'], bt: ['', 'hahaanggi/ito (sa-ompu)', 'hahaanggi/ito (sa-ompu)'], en: ['first cousin', 'second cousin', 'third cousin'] }[vocab];
	return ord[k - 1] ?? (vocab === 'en' ? `${k}th cousin` : `${ord[0]} ${k} kali`);
}

function bloodTerm(ctx: Ctx, r: Relation & { type: 'blood' }): string {
	const { g, a, b, vocab } = ctx;
	const { up, down } = r;
	if (down === 0) return ANCESTOR[vocab](up, b.sex);
	if (up === 0) return DESCENDANT[vocab](down, b.sex);
	if (up === 1 && down === 1) return siblingTerm(ctx, r.half);
	if (up === 2 && down === 1) {
		const parent = g.persons.get(r.path[0].to);
		return parent ? uncleAuntTerm(ctx, parent, b) : ANCESTOR[vocab](1, b.sex);
	}
	if (up === 1 && down === 2) {
		const sibling = g.persons.get(r.path[r.path.length - 1].from);
		return sibling ? nephewTerm(ctx, sibling) : DESCENDANT[vocab](1, b.sex);
	}
	if (up === 3 && down === 1)
		return { id: bySex(b.sex, 'kakek', 'nenek') + ' (saudara kakek/nenek)', jv: 'simbah', su: bySex(b.sex, 'aki', 'nini'), mn: bySex(b.sex, 'inyiak', 'anduang'), bt: bySex(b.sex, 'ompung doli', 'ompung boru', 'ompung'), en: bySex(b.sex, 'great-uncle', 'great-aunt', 'great-uncle/aunt') }[vocab];
	if (up === 1 && down === 3)
		return { id: 'cucu keponakan', jv: 'putu ponakan', su: 'incu alo', mn: 'cucu kamanakan', bt: 'pahompu', en: bySex(b.sex, 'grandnephew', 'grandniece', 'grandnephew/niece') }[vocab];
	if (up === down) return cousinTerm(ctx, up - 1, r);
	const k = Math.min(up, down) - 1;
	const removed = Math.abs(up - down);
	if (vocab === 'en') return `${cousinTerm(ctx, k, r)} ${removed === 1 ? 'once' : removed === 2 ? 'twice' : `${removed} times`} removed`;
	if (k >= 1 && up > down) {
		const label = { id: bySex(b.sex, 'paman', 'bibi', 'paman/bibi'), jv: bySex(b.sex, 'pakdhe/paklik', 'budhe/bulik'), su: bySex(b.sex, 'emang/uwa', 'bibi/uwa'), mn: bySex(b.sex, 'mamak', 'etek'), bt: bySex(b.sex, 'amang tua/uda', 'inang tua/uda'), en: '' }[vocab];
		const of = { id: 'dari orang tua', jv: 'saka wong tuwa', su: 'ti kolot', mn: 'dari urang tuo', bt: 'sian natua-tua', en: '' }[vocab];
		return `${label} (${cousinTerm(ctx, k, r)} ${of})`;
	}
	if (k >= 1 && down > up) {
		const childOf = { id: 'anak dari', jv: 'anake', su: 'anak ti', mn: 'anak dari', bt: 'anak ni', en: '' }[vocab];
		return `${nephewTerm(ctx, b)} (${childOf} ${cousinTerm(ctx, k, r)})`;
	}
	return { id: 'kerabat sedarah', jv: 'sedulur', su: 'dulur', mn: 'dunsanak', bt: 'dongan sabutuha', en: 'blood relative' }[vocab];
}

function spouseTerm(vocab: Vocab, b: Person): string {
	return {
		id: bySex(b.sex, 'suami', 'istri', 'pasangan'),
		jv: bySex(b.sex, 'bojo (garwa kakung)', 'bojo (garwa putri)', 'bojo'),
		su: bySex(b.sex, 'salaki', 'pamajikan', 'jodo'),
		mn: bySex(b.sex, 'suami (urang sumando)', 'istri', 'pasangan'),
		bt: bySex(b.sex, 'amanta (suami)', 'inanta (istri)', 'pasangan'),
		en: bySex(b.sex, 'husband', 'wife', 'spouse')
	}[vocab];
}

function affinalTerm(ctx: Ctx, r: Relation & { type: 'affinal' }): string {
	const { g, a, b, vocab } = ctx;
	const { up, down } = r.inner;
	const spouse = g.persons.get(r.spouseId)!;
	if (r.via === 'spouse-of-relative') {
		// B married to A's blood relative
		if (up === 1 && down === 0) return { id: bySex(b.sex, 'ayah tiri', 'ibu tiri', 'orang tua tiri'), jv: bySex(b.sex, 'bapak tiri', 'ibu tiri'), su: bySex(b.sex, 'bapa tere', 'indung tere'), mn: bySex(b.sex, 'apak tiri', 'amak tiri'), bt: bySex(b.sex, 'amang (tiri)', 'inang (tiri)'), en: bySex(b.sex, 'stepfather', 'stepmother', 'step-parent') }[vocab];
		if (up === 0 && down === 1) return { id: 'menantu', jv: 'mantu', su: 'minantu', mn: 'minantu', bt: bySex(b.sex, 'hela', 'parumaen', 'hela/parumaen'), en: bySex(b.sex, 'son-in-law', 'daughter-in-law', 'child-in-law') }[vocab];
		if (up === 0 && down === 2) return { id: 'cucu menantu', jv: 'putu mantu', su: 'incu minantu', mn: 'cucu minantu', bt: 'pahompu', en: bySex(b.sex, 'grandson-in-law', 'granddaughter-in-law') }[vocab];
		if (up === 1 && down === 1) {
			if (vocab === 'bt') return a.sex === 'M' && b.sex === 'M' ? 'lae' : a.sex === 'F' && b.sex === 'F' ? 'eda' : 'ipar';
			if (vocab === 'mn' && b.sex === 'M') return 'urang sumando';
			return { id: 'ipar', jv: 'ipe', su: 'adi/lanceuk beuteung', mn: 'ipa', bt: 'ipar', en: bySex(b.sex, 'brother-in-law', 'sister-in-law', 'sibling-in-law') }[vocab];
		}
		if (up === 2 && down === 1) {
			const parent = g.persons.get(r.inner.path[0].to);
			return parent ? uncleAuntTerm(ctx, parent, spouse) : bloodTerm(ctx, r.inner);
		}
		if (up >= 2 && down === 0) return ANCESTOR[vocab](up, b.sex);
	}
	if (r.via === 'relative-of-spouse') {
		if (up === 0 && down === 1) return { id: 'anak tiri', jv: 'anak tiri', su: 'anak tere', mn: 'anak tiri', bt: 'anak/boru (tiri)', en: bySex(b.sex, 'stepson', 'stepdaughter', 'stepchild') }[vocab];
		if (up === 1 && down === 0) return { id: 'mertua', jv: 'maratuwa', su: 'mitoha', mn: 'mintuo', bt: 'simatua', en: bySex(b.sex, 'father-in-law', 'mother-in-law', 'parent-in-law') }[vocab];
		if (up === 2 && down === 0) return { id: bySex(b.sex, 'kakek mertua', 'nenek mertua'), jv: 'simbah maratuwa', su: bySex(b.sex, 'aki mitoha', 'nini mitoha'), mn: 'inyiak mintuo', bt: 'ompung', en: bySex(b.sex, 'grandfather-in-law', 'grandmother-in-law') }[vocab];
		if (up === 1 && down === 1) {
			if (vocab === 'bt') return a.sex === 'M' && b.sex === 'M' ? 'lae' : a.sex === 'F' && b.sex === 'F' ? 'eda' : a.sex === 'M' ? 'pariban (ipar)' : 'ipar';
			return { id: 'ipar', jv: 'ipe', su: 'adi/lanceuk beuteung', mn: 'ipa', bt: 'ipar', en: bySex(b.sex, 'brother-in-law', 'sister-in-law', 'sibling-in-law') }[vocab];
		}
		if (up === 1 && down === 2) return { id: 'keponakan (dari pasangan)', jv: 'ponakan', su: 'alo', mn: 'kamanakan', bt: 'bere', en: bySex(b.sex, 'nephew', 'niece', 'nephew/niece') }[vocab];
		if (up === 0 && down >= 2) return `${DESCENDANT[vocab](down, b.sex)} ${vocab === 'en' ? '(step)' : '(tiri)'}`;
	}
	if (r.via === 'spouse-of-relative-of-spouse') {
		if (up === 0 && down === 1) return { id: 'besan', jv: 'besan', su: 'besan', mn: 'bisan', bt: 'besan (lae/eda)', en: 'co-parent-in-law' }[vocab];
		if (up === 1 && down === 0) return { id: 'besan', jv: 'besan', su: 'besan', mn: 'bisan', bt: 'besan', en: 'co-parent-in-law' }[vocab];
		if (up === 1 && down === 1) return { id: 'ipar (suami/istri dari ipar)', jv: 'ipe', su: 'adi/lanceuk beuteung', mn: 'ipa', bt: a.sex === b.sex ? (a.sex === 'M' ? 'lae' : 'eda') : 'ipar', en: 'co-sibling-in-law' }[vocab];
	}
	const innerCtx = r.via === 'relative-of-spouse' ? { ...ctx, a: spouse } : { ...ctx, b: spouse };
	const innerTerm = bloodTerm(innerCtx, r.inner);
	if (r.via === 'spouse-of-relative') return `${spouseTerm(vocab, b)} ${vocab === 'en' ? 'of your' : 'dari'} ${innerTerm}`;
	return `${innerTerm} ${vocab === 'en' ? "of your spouse" : 'dari pasangan'}`;
}

export function kinshipTerm(g: Graph, aId: string, bId: string, vocab: Vocab, relation?: Relation): string {
	const a = g.persons.get(aId);
	const b = g.persons.get(bId);
	if (!a || !b) return '';
	const r = relation ?? relate(g, aId, bId);
	const ctx = { g, a, b, vocab };
	switch (r.type) {
		case 'self':
			return vocab === 'en' ? 'self' : 'diri sendiri';
		case 'none':
			return vocab === 'en' ? 'no known relationship' : 'belum ditemukan hubungannya';
		case 'spouse':
			return spouseTerm(vocab, b);
		case 'blood':
			return bloodTerm(ctx, r);
		case 'affinal':
			return affinalTerm(ctx, r);
	}
}
