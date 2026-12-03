import { beforeEach, describe, expect, it } from 'vitest';
import { HlcClock } from '#lib/sync/hlc.js';
import { db, useDatabase } from './db';
import { applyRemoteOps, commit, mergeBaseRows, reduceOps, setClock, exportRows } from './ops';
import type { Op } from './db';

let n = 0;
beforeEach(async () => {
	useDatabase(`test-${++n}`);
	setClock(new HlcClock('dev-a'));
	await db.trees.put({ id: 't', name: 'T', role: 'owner', createdAt: 0 });
});

describe('ops', () => {
	it('commit applies and queues', async () => {
		await commit('t', [{ kind: 'person', id: 'p1', patch: { givenName: 'Umar', sex: 'M' } }]);
		const row = await db.entities.get(['t', 'person', 'p1']);
		expect(row?.data.givenName).toBe('Umar');
		expect(await db.outbox.count()).toBe(1);
	});

	it('per-field last writer wins and is idempotent', async () => {
		const opA: Op = { id: '1', k: 'person', e: 'p', p: { givenName: 'A', sex: 'M' }, h: '0000000000010:00000:x' };
		const opB: Op = { id: '2', k: 'person', e: 'p', p: { givenName: 'B' }, h: '0000000000020:00000:y' };
		await applyRemoteOps('t', [opB, opA]);
		await applyRemoteOps('t', [opA]);
		const row = await db.entities.get(['t', 'person', 'p']);
		expect(row?.data).toMatchObject({ givenName: 'B', sex: 'M' });
	});

	it('set fields merge concurrent child additions', async () => {
		const a: Op = { id: '1', k: 'family', e: 'f', p: { 'children:c1': { relation: 'biological', order: 1 } }, h: '0000000000010:00000:x' };
		const b: Op = { id: '2', k: 'family', e: 'f', p: { 'children:c2': { relation: 'biological', order: 2 } }, h: '0000000000011:00000:y' };
		await applyRemoteOps('t', [a, b]);
		const row = await db.entities.get(['t', 'family', 'f']);
		expect((row?.data.children as { personId: string }[]).map((c) => c.personId)).toEqual(['c1', 'c2']);
	});

	it('undo via inverse', async () => {
		await commit('t', [{ kind: 'person', id: 'p', patch: { givenName: 'X' } }]);
		const res = await commit('t', [{ kind: 'person', id: 'p', patch: { givenName: 'Y' } }]);
		await commit('t', res.inverse);
		expect((await db.entities.get(['t', 'person', 'p']))?.data.givenName).toBe('X');
	});

	it('base rows reduce and merge', async () => {
		const ops: Op[] = [
			{ id: '1', k: 'person', e: 'p', p: { givenName: 'A' }, h: '0000000000010:00000:x' },
			{ id: '2', k: 'person', e: 'p', p: { givenName: 'B', bio: 'x' }, h: '0000000000020:00000:x' },
			{ id: '3', k: 'person', e: 'p', p: { bio: null }, h: '0000000000030:00000:x' }
		];
		const base = reduceOps([], ops);
		expect(base[0].f).toEqual({ givenName: 'B' });
		await mergeBaseRows('t', base);
		const rows = await exportRows('t');
		expect(rows[0].f).toEqual({ givenName: 'B' });
		expect(rows[0].c.bio).toBe('0000000000030:00000:x');
	});
});
