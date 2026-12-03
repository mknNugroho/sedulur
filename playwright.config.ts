import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	webServer: { command: 'npm run build && npm run preview', port: 4173, reuseExistingServer: !process.env.CI },
	testMatch: '**/*.e2e.{ts,js}',
	use: { baseURL: 'http://localhost:4173', locale: 'id-ID' },
	projects: [
		{ name: 'mobile-360', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } } },
		{ name: 'mobile-320', use: { ...devices['Pixel 7'], viewport: { width: 320, height: 640 } } }
	]
});
