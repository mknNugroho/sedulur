import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAppSettings, getDb, requireSuperadmin, setAppSettings } from '#lib/server/db.js';
import { getEnv } from '#lib/server/session.js';
import { getSuperadminPhone, sendWaMessage } from '#lib/server/wa.js';
import { DELETED, materialize } from '#lib/db/codec.js';
import type { FieldValue } from '#lib/db/db.js';
import { buildGraph, emptyTreeData } from '#lib/model/graph.js';
import { fullName } from '#lib/model/names.js';
import type { Person } from '#lib/model/types.js';
import { upcomingDates } from '#lib/calendar/upcoming.js';

const KIND_LABEL: Record<string, string> = {
	birthday: 'Ulang tahun',
	weton: 'Weton',
	haul: 'Haul',
	selamatan: 'Selamatan',
	'death-anniversary': 'Peringatan wafat'
};

export const POST: RequestHandler = async (event) => {
	const env = getEnv(event);
	const cronSecret = (event.platform?.env as Record<string, string | undefined> | undefined)?.CRON_SECRET;
	const authHeader = event.request.headers.get('authorization');
	const isCron = !!cronSecret && authHeader === `Bearer ${cronSecret}`;

	const db = isCron ? await getDb(event) : (await requireSuperadmin(event, true)).db;
	const body = (await event.request.json().catch(() => ({}))) as { force?: boolean };

	const settings = await getAppSettings(db, ['wa_notify_reminders', 'wa_reminder_last_sent']);
	if (!body.force && settings.wa_notify_reminders !== '1') {
		return json({ ok: true, skipped: 'disabled' });
	}

	const todayKey = new Date().toISOString().slice(0, 10);
	if (!body.force && settings.wa_reminder_last_sent === todayKey) {
		return json({ ok: true, skipped: 'already_sent_today' });
	}

	const adminPhone = await getSuperadminPhone(db);
	if (!adminPhone) error(400, 'no_admin_phone');

	const [treesRes, opsRes] = await Promise.all([
		db.prepare('SELECT id, name FROM trees').all<{ id: string; name: string }>(),
		db.prepare("SELECT tree_id, e, p FROM ops WHERE k = 'person' ORDER BY seq ASC").all<{ tree_id: string; e: string; p: string }>()
	]);

	const byTree = new Map<string, Map<string, Record<string, FieldValue>>>();
	for (const op of opsRes.results) {
		const map = byTree.get(op.tree_id) ?? new Map<string, Record<string, FieldValue>>();
		byTree.set(op.tree_id, map);
		const cur = map.get(op.e) ?? {};
		try {
			Object.assign(cur, JSON.parse(op.p) as Record<string, FieldValue>);
			map.set(op.e, cur);
		} catch {
			// skip malformed op
		}
	}

	const lines: string[] = [];
	for (const tree of treesRes.results) {
		const fieldsMap = byTree.get(tree.id);
		if (!fieldsMap) continue;
		const td = emptyTreeData();
		for (const [id, fields] of fieldsMap) {
			if (fields[DELETED]) continue;
			td.persons.set(id, materialize('person', id, fields) as Person);
		}
		const g = buildGraph(td);
		const items = upcomingDates(g, { days: 1, hijri: true, javanese: true });
		for (const item of items) {
			const when = item.inDays === 0 ? 'Hari ini' : 'Besok';
			const label = KIND_LABEL[item.kind] ?? item.kind;
			const extra = item.detail ? ` (${item.detail})` : item.years ? ` ke-${item.years}` : '';
			lines.push(`• [${tree.name}] ${when}: ${label}${extra} — ${fullName(item.person)}`);
		}
	}

	if (!lines.length) {
		return json({ ok: true, sent: false, count: 0 });
	}

	const message = `*Pengingat Keluarga Sedulur*\n${lines.slice(0, 20).join('\n')}`;
	const res = await sendWaMessage(env.WA_GATEWAY_URL, env.WA_GATEWAY_TOKEN, adminPhone, message);
	if (res.ok) {
		await setAppSettings(db, { wa_reminder_last_sent: todayKey });
	}

	return json({ ok: res.ok, sent: res.ok, count: lines.length, response: res.response });
};
