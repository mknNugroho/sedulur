import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireSuperadmin } from '#lib/server/db.js';

type OtpLogRow = {
	id: string;
	phone: string;
	code: string;
	status: 'sent' | 'failed' | 'verified' | 'expired';
	provider_response: string | null;
	created_at: number;
};

export const GET: RequestHandler = async (event) => {
	const { db } = await requireSuperadmin(event);
	const { results } = await db
		.prepare('SELECT id, phone, code, status, provider_response, created_at FROM otp_logs ORDER BY created_at DESC LIMIT 100')
		.all<OtpLogRow>();

	return json({
		logs: results.map((r) => ({
			id: r.id,
			phone: r.phone,
			code: r.code,
			status: r.status,
			providerResponse: r.provider_response ?? undefined,
			createdAt: r.created_at
		}))
	});
};
