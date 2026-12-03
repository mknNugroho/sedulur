import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/session.js';

export const GET: RequestHandler = async (event) => {
	const env = getEnv(event);
	return json({
		authConfigured: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET),
		clientId: env.GOOGLE_CLIENT_ID || null,
		appId: env.GOOGLE_APP_ID || null,
		apiKey: env.GOOGLE_API_KEY || null
	});
};
