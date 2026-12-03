import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('sedulur.onboarding', '"done"');
		localStorage.setItem('sedulur.tips', '["add-relative","nav"]');
	});
});

async function expectNoHorizontalOverflow(page: Page) {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth, 'page is wider than the viewport').toBeLessThanOrEqual(clientWidth + 1);
}

async function createTree(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Coba tanpa login' }).click();
	await page.getByLabel('Nama silsilah').fill('Keluarga Santoso');
	await page.getByRole('button', { name: 'Buat', exact: true }).click();
	await page.waitForURL(/\/t\/[^/]+$/);
	return page.url();
}

async function addFirstPerson(page: Page) {
	await page.getByRole('button', { name: 'Tambah orang pertama' }).click();
	await page.locator('#pf-given').fill('Budi');
	await page.locator('#pf-surname').fill('Santoso');
	await page.getByRole('radio', { name: 'Laki-laki' }).click();
	await page.getByRole('button', { name: 'Simpan' }).click();
	await page.waitForURL(/\/p\//);
	await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
	return page.url();
}

async function addRelative(page: Page, button: RegExp, name: string) {
	await page.getByRole('button', { name: button }).first().click();
	const dialog = page.getByRole('dialog');
	await dialog.locator('#ar-given').fill(name);
	await expectNoHorizontalOverflow(page);
	await dialog.getByRole('button', { name: 'Simpan' }).click();
	await expect(dialog).toBeHidden();
}

test('landing fits the screen', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Coba tanpa login' })).toBeVisible();
	await expectNoHorizontalOverflow(page);
});

test('build a small family from the phone', async ({ page }) => {
	const treeUrl = await createTree(page);
	const personUrl = await addFirstPerson(page);

	await addRelative(page, /^Ayah$/, 'Slamet');
	await addRelative(page, /^Ibu$/, 'Sri');
	await addRelative(page, /^Pasangan$/, 'Ani');
	await addRelative(page, /^Anak$/, 'Dewi');

	await page.goto(personUrl);
	const family = page.locator('[data-slot=card]').filter({ hasText: 'Keluarga' }).first();
	for (const name of ['Slamet', 'Sri', 'Ani', 'Dewi Santoso'])
		await expect(family.getByRole('link', { name })).toBeVisible();
	await expect(page.getByText('Ditambahkan').first()).toBeVisible();
	await expect(page.getByText('givenName')).toHaveCount(0);

	const row = family.getByRole('link', { name: 'Slamet' });
	const box = await row.evaluate(
		(a) => a.closest('[data-slot=item]')!.getBoundingClientRect().height
	);
	expect(box).toBeGreaterThanOrEqual(40);
	await family
		.locator('[data-slot=item]')
		.filter({ hasText: 'Slamet' })
		.click({ position: { x: 8, y: 8 } });
	await expect(page.getByRole('heading', { name: 'Slamet' })).toBeVisible();

	await page.goto(`${treeUrl}/people`);
	await expect(page.getByText('5 orang')).toBeVisible();
});

test('every tree page fits a phone screen', async ({ page }) => {
	const treeUrl = await createTree(page);
	await addFirstPerson(page);
	for (const path of [
		'',
		'/people',
		'/tree',
		'/map',
		'/places',
		'/timeline',
		'/dates',
		'/kinship',
		'/settings'
	]) {
		await page.goto(treeUrl + path);
		await expect(page.locator('[data-bottom-nav]')).toBeVisible();
		await expectNoHorizontalOverflow(page);
	}
});

test('search finds a person', async ({ page }) => {
	await createTree(page);
	await addFirstPerson(page);
	await page.getByRole('button', { name: 'Cari' }).first().click();
	await page.getByPlaceholder(/Ketik nama/).fill('bud');
	await page.getByRole('option', { name: /Budi Santoso/ }).click();
	await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
});

test('more menu opens the sidebar', async ({ page }) => {
	await createTree(page);
	await page.locator('[data-bottom-nav] button').click();
	await expect(page.getByRole('link', { name: 'Linimasa' })).toBeVisible();
});

test('empty map leads straight to the new place form', async ({ page }) => {
	const treeUrl = await createTree(page);
	await page.goto(`${treeUrl}/map`);
	await page.getByRole('link', { name: 'Tempat baru' }).click();
	await expect(page.getByRole('heading', { name: 'Tempat baru' })).toBeVisible();
	await expect(page).toHaveURL(/\/places$/);
});

test('example tree is filled in and explorable', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Lihat contoh silsilah' }).click();
	await page.waitForURL(/\/t\/[^/]+$/);
	const treeUrl = page.url();
	await expect(page.getByText('Ini silsilah contoh')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Bani Umar (contoh)' })).toBeVisible();
	await expect(page.getByRole('link', { name: /18\s*Orang/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /3\s*Foto/ })).toBeVisible();
	await expect(page.getByText('hari lagi').first()).toBeVisible();
	await expect(page.getByText(/Ulang tahun ke-/).first()).toBeVisible();

	for (const path of ['/tree', '/map', '/timeline', '/dates', '/people']) {
		await page.goto(treeUrl + path);
		await expect(page.locator('[data-bottom-nav]')).toBeVisible();
		await expectNoHorizontalOverflow(page);
	}

	await page.getByRole('link', { name: /^US Umar Said/ }).click();
	await expect(page.getByRole('heading', { name: 'Umar Said' })).toBeVisible();
	await expect(page.getByText('Naik haji bersama Mbah Putri')).toBeVisible();

	await page.goto('/');
	await expect(page.getByRole('link', { name: /Bani Umar \(contoh\)/ })).toHaveCount(1);
});

test('example banner leads to starting your own tree', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Lihat contoh silsilah' }).click();
	await page.waitForURL(/\/t\//);
	const first = page.url();
	await page.getByRole('link', { name: 'Buat silsilah sendiri' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
	await page.keyboard.press('Escape');
	await expect(page.getByText('Lihat contoh silsilah')).toHaveCount(0);
	await page.goto(first);
	await expect(page.getByText('Ini silsilah contoh')).toBeVisible();
});
