declare global {
	namespace App {
		interface Platform {
			env: Env & {
				GOOGLE_CLIENT_ID?: string;
				GOOGLE_CLIENT_SECRET?: string;
				GOOGLE_APP_ID?: string;
				GOOGLE_API_KEY?: string;
				SESSION_SECRET?: string;
				SUPERADMIN_EMAIL?: string;
				WA_GATEWAY_URL?: string;
				WA_GATEWAY_TOKEN?: string;
				DB?: D1Database;
				MEDIA?: R2Bucket;
			};
			ctx: ExecutionContext;
			caches: CacheStorage & { default: Cache };
		}
	}
}

export {};
