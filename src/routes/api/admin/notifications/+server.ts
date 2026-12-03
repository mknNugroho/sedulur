import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAppSettings, requireSuperadmin, setAppSettings } from '#lib/server/db.js';
import { getSuperadminPhone, normalizePhone } from '#lib/server/wa.js';

const SETTING_KEYS = [
	'wa_notify_new_user',
	'wa_notify_new_suggestion',
	'wa_notify_reminders',
	'wa_notify_admin_phone',
	'wa_reminder_last_sent'
];

export const GET: RequestHandler = async (event) => {
	const { db } = await requireSuperadmin(event);
	const [s, fallbackPhone] = await Promise.all([getAppSettings(db, SETTING_KEYS), getSuperadminPhone(db)]);

	return json({
		newUser: s.wa_notify_new_user === '1',
		newSuggestion: s.wa_notify_new_suggestion === '1',
		reminders: s.wa_notify_reminders === '1',
		adminPhone: s.wa_notify_admin_phone ?? fallbackPhone ?? '',
		lastReminderDate: s.wa_reminder_last_sent ?? undefined
	});
};

export const PATCH: RequestHandler = async (event) => {
	const { db } = await requireSuperadmin(event, true);
	const body = (await event.request.json().catch(() => null)) as {
		newUser?: unknown;
		newSuggestion?: unknown;
		reminders?: unknown;
		adminPhone?: unknown;
	} | null;

	const patch: Record<string, string> = {};
	if (typeof body?.newUser === 'boolean') patch.wa_notify_new_user = body.newUser ? '1' : '0';
	if (typeof body?.newSuggestion === 'boolean') patch.wa_notify_new_suggestion = body.newSuggestion ? '1' : '0';
	if (typeof body?.reminders === 'boolean') patch.wa_notify_reminders = body.reminders ? '1' : '0';
	if (typeof body?.adminPhone === 'string') {
		const normalized = body.adminPhone.trim() ? normalizePhone(body.adminPhone.trim()) : '';
		if (body.adminPhone.trim() && !normalized) {
			return json({ error: 'invalid_phone' }, { status: 400 });
		}
		patch.wa_notify_admin_phone = normalized ?? '';
	}

	await setAppSettings(db, patch);
	return json({ ok: true });
};
