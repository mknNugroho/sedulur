import { expect, test } from '@playwright/test';

test('choose English, then start a tree from yourself', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /Pilih bahasa/ })).toBeVisible();
	await page.getByRole('button', { name: /English/ }).click();

	await expect(page.getByRole('heading', { name: 'How would you like to start?' })).toBeVisible();
	await page.getByRole('button', { name: /Start with me/ }).click();

	await page.getByLabel('Given name').fill('Budi');
	await page.getByLabel(/Surname/).fill('Santoso');
	await page.getByRole('radio', { name: 'Male', exact: true }).click();
	await expect(page.getByLabel('Tree name')).toHaveValue("Santoso's family");
	await page.getByRole('button', { name: 'Create my tree' }).click();

	await page.waitForURL(/\/p\//);
	await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
	const tip = page.locator('[data-tip=add-relative]');
	await expect(tip).toBeVisible();
	await tip.getByRole('button', { name: 'Got it' }).click();
	await expect(tip).toBeHidden();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
	await expect(tip).toBeHidden();

	await page.goto('/');
	await expect(page.locator('[data-onboarding]')).toHaveCount(0);
	await expect(page.getByRole('link', { name: /Santoso's family/ })).toBeVisible();
});

test('pick the example tree and see the navigation tip once', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: /Bahasa Indonesia/ }).click();
	await page.getByRole('button', { name: /Lihat contoh dulu/ }).click();
	await page.waitForURL(/\/t\/[^/]+$/);
	await expect(page.getByText('Ini silsilah contoh')).toBeVisible();

	const tip = page.locator('[data-tip=nav]');
	await expect(tip).toBeVisible();
	await tip.getByRole('button', { name: 'Mengerti' }).click();
	await expect(tip).toBeHidden();
	await page.goto(page.url() + '/people');
	await expect(page.getByText('18 orang')).toBeVisible();
	await expect(tip).toBeHidden();
});

test('skip goes straight to the app and can be replayed from settings', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Lewati' }).click();
	await expect(page.locator('[data-onboarding]')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Coba tanpa login' })).toBeVisible();
	await page.reload();
	await expect(page.locator('[data-onboarding]')).toHaveCount(0);

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Ulangi panduan awal' }).click();
	await expect(page.getByRole('heading', { name: /Pilih bahasa/ })).toBeVisible();
});

test('back from the name step returns to the start choices', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: /Bahasa Indonesia/ }).click();
	await page.getByRole('button', { name: /Mulai dari saya/ }).click();
	await expect(page.getByRole('heading', { name: 'Siapa nama Anda?' })).toBeVisible();
	await page.getByRole('button', { name: 'Kembali' }).click();
	await expect(page.getByRole('heading', { name: 'Mau mulai dari mana?' })).toBeVisible();
});
