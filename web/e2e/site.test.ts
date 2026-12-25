import { expect, test } from '@playwright/test';

const CATALOG = '/manuals/tm-9-6115-672-24p';
const MANUALS = [CATALOG, '/manuals/tm-5-692-1', '/manuals/tm-5-693'];

// One page of every kind.
const PAGES = [
	'/',
	'/library',
	'/library/add',
	'/agents',
	'/rounds/shared',
	'/search',
	'/search?q=battery',
	'/search?q=no-such-thing',
	'/parts/96-23561',
	'/parts/no-such-part',
	`${CATALOG}/parts`,
	`${CATALOG}/figures/5/3`,
	...MANUALS.flatMap((manual) =>
		['', '/read', '/figures', '/tables', '/notices', '/details', '/source/20'].map(
			(view) => manual + view
		)
	)
];

for (const path of PAGES) {
	test(`${path} works and fits a phone`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(message.text());
		});
		await page.setViewportSize({ width: 390, height: 844 });
		const response = await page.goto(path, { waitUntil: 'networkidle' });
		expect(response?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, 'pixels that the page is too wide').toBeLessThanOrEqual(0);
		expect(errors).toEqual([]);
	});
}

test('no link leads nowhere', async ({ request }) => {
	test.setTimeout(120_000);
	const links = async (path: string) => {
		const html = await (await request.get(path)).text();
		return [...html.matchAll(/href="(\/[^"#]*)/g)].map((match) => match[1].replaceAll('&amp;', '&'));
	};
	const covers = (await Promise.all(MANUALS.map(links))).flat();
	const reader = [...new Set(covers)].filter((href) => href.includes('/read'));
	expect(reader.length).toBeGreaterThan(MANUALS.length);

	const pages = [...PAGES, ...reader];
	const found = new Set((await Promise.all(pages.map(links))).flat());
	const queue = [...found];
	const broken: string[] = [];
	const check = async () => {
		for (let href = queue.pop(); href; href = queue.pop()) {
			const response = await request.get(href);
			if (!response.ok()) broken.push(`${response.status()} ${href}`);
		}
	};
	await Promise.all(Array.from({ length: 8 }, check));
	expect(broken).toEqual([]);
});

test('what does not exist is not found', async ({ request }) => {
	for (const path of [
		'/manuals/none',
		'/blocks/none',
		`${CATALOG}/read/none`,
		`${CATALOG}/figures/5/99`,
		`${CATALOG}/source/9999`,
		`${CATALOG}/files/pages/none.webp`
	]) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
});

test('search from the keyboard finds a part without its dashes', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog', { name: 'Search' });
	await search.getByRole('combobox').fill('9623561');
	await expect(search.getByRole('option').first()).toContainText('96-23561');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/parts/96-23561');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('96-23561');
	await expect(search).toBeHidden();
});

test('words lead to the results, which say what model each part is for', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog', { name: 'Search' });
	await search.getByRole('combobox').fill('voltage regulator');
	const part = search.getByRole('option').filter({ hasText: 'AVR400' });
	await expect(part).toContainText('Only for MEP-816B');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/search\?q=voltage/);
	const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'AVR400' });
	await expect(row.first()).toContainText('Only for MEP-816B');
});

test('a mistyped number finds no lookalikes and offers the one it is close to', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog', { name: 'Search' });
	await search.getByRole('combobox').fill('88 21962');
	await expect(search.getByRole('status')).toContainText('No part or stock number');
	await expect(search.getByRole('option').filter({ hasText: '88-21961' })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/search\?q=88/);
	await expect(page.getByRole('main')).toContainText('No part or stock number');
	await expect(page.getByRole('main').getByRole('link', { name: '88-21961' })).toBeVisible();
});

test('a search counts a part as often as its page does', async ({ page }) => {
	await page.goto('/search?q=88-21961', { waitUntil: 'networkidle' });
	const times = /Listed (\d+) times/;
	const said = (await page.getByRole('main').innerText()).match(times)?.[1];
	await page.goto('/parts/88-21961');
	expect((await page.getByRole('main').innerText()).match(times)?.[1]).toBe(said);
});

test('a round keeps a problem, can be found again and is sent whole', async ({ page }) => {
	await page.goto('/manuals/tm-5-692-1/schedule?every=week', { waitUntil: 'networkidle' });
	const checks = page.getByRole('main').getByRole('checkbox');
	const total = await checks.count();
	expect(total).toBeGreaterThan(2);
	await checks.nth(0).check();
	const problem = page.getByRole('button', { name: 'Problem', exact: true }).nth(1);
	await problem.click();
	await page.getByRole('textbox', { name: /^Note on:/ }).fill('Leaks at the pump');
	await page.getByRole('textbox', { name: 'Machine' }).fill('Generator 1');
	const status = `2 of ${total} checked, 1 problem`;
	await expect(page.getByRole('main')).toContainText(status);

	await page.goto('/', { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: /Generator 1/ }).click();
	await expect(page).toHaveURL(/schedule\?every=week/);
	await expect(page.getByRole('textbox', { name: /^Note on:/ })).toHaveValue('Leaks at the pump');

	const link = await page.getByRole('link', { name: 'See what they will see' }).getAttribute('href');
	const context = await page.context().browser()!.newContext();
	const other = await context.newPage();
	await other.goto(new URL(link!, page.url()).href, { waitUntil: 'networkidle' });
	const main = other.getByRole('main');
	await expect(main.getByRole('heading', { level: 1 })).toHaveText('Generator 1');
	await expect(main).toContainText(status);
	await expect(main.getByRole('region', { name: /^Problems/ })).toContainText('Leaks at the pump');
	await expect(main.getByRole('region', { name: /^Not checked/ }).getByRole('listitem')).toHaveCount(
		total - 2
	);
	await context.close();
});

test('a part number with a slash has a page, by link and by address', async ({ page }) => {
	await page.goto('/search?q=1/0SGT', { waitUntil: 'networkidle' });
	await page.getByRole('main').getByRole('link', { name: '1/0SGT' }).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('1/0SGT');
	await page.reload();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('1/0SGT');
});

test('a callout lights its row, and a row its callout', async ({ page }) => {
	await page.goto(`${CATALOG}/figures/5/3`, { waitUntil: 'networkidle' });
	const callout = page.getByRole('button', { name: /^Callout \d+$/ }).first();
	const item = (await callout.getAttribute('aria-label'))!.replace('Callout ', '');
	await callout.focus();
	await page.keyboard.press('Enter');
	const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: item, exact: true }) });
	await expect(row.first()).toHaveClass(/active/);
	await callout.blur();
	await row.first().hover();
	await expect(callout).toHaveClass(/lit/);
});

test('a tap before the scripts have loaded is not lost', async ({ page }) => {
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(/\/_app\/.*\.js$/, async (route) => {
		await held;
		await route.continue();
	});
	await page.goto(`${CATALOG}/figures/5/3`, { waitUntil: 'commit' });
	const callout = page.getByRole('button', { name: /^Callout \d+$/ }).first();
	const item = (await callout.getAttribute('aria-label'))!.replace('Callout ', '');
	const row = page
		.getByRole('row')
		.filter({ has: page.getByRole('cell', { name: item, exact: true }) })
		.first();
	await row.getByRole('cell').first().click();
	// The row shows at once that it was tapped, and its callout follows.
	await expect(row).toHaveAttribute('data-tapped');
	await expect(row).not.toHaveClass(/active/);
	await page.mouse.move(0, 0);
	release();
	await expect(row).toHaveClass(/active/);
	await expect(callout).toHaveClass(/lit/);
	await expect(row).not.toHaveAttribute('data-tapped');
});

test('a passage can be checked against its page', async ({ page }) => {
	await page.goto('/manuals/tm-5-692-1/read/chapter-24', { waitUntil: 'networkidle' });
	await page.getByRole('checkbox', { name: /Show source pages/ }).check();
	await page.getByRole('button', { name: /View on source page/ }).nth(3).click();
	const drawer = page.getByRole('complementary', { name: 'Source page' });
	const picture = drawer.getByRole('img');
	await expect(picture).toBeVisible();
	await expect
		.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(0);
	await expect(drawer.locator('svg rect')).not.toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(drawer).toBeHidden();
});

test("an agent's citation leads to the passage", async ({ page, request }) => {
	const { API } = test.info().config.metadata;
	const url = `${API}/v1/manuals/tm-5-692-1/blocks?key=table-24-1/row-23`;
	const [row] = await (await request.get(url)).json();
	const id = row.annotation.block_id;
	await page.goto(`/blocks/${id}`);
	await expect(page).toHaveURL(`/manuals/tm-5-692-1/read/chapter-24#${id}`);
	await expect(page.locator(`[id="${id}"]`)).toBeVisible();
});

test('the agents page lists the tools that the server has', async ({ page, request }) => {
	const { API } = test.info().config.metadata;
	const answer = await request.post(`${API}/mcp`, {
		headers: { accept: 'application/json, text/event-stream' },
		data: { jsonrpc: '2.0', id: 1, method: 'tools/list' }
	});
	const { tools } = (await answer.json()).result;
	expect(tools.length).toBeGreaterThan(0);
	await page.goto('/agents');
	for (const { name } of tools) {
		await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
	}
});

test('drawings are served safely, and only once', async ({ request }) => {
	const { API } = test.info().config.metadata;
	const sheet = await request.get(`${API}/v1/manuals/tm-9-6115-672-24p/figures/5/sheets/3`);
	const { image } = (await sheet.json()).sheet.annotation.data;
	const url = `${CATALOG}/files/${image}`;
	const first = await request.get(url);
	expect(first.status()).toBe(200);
	const headers = first.headers();
	expect(headers['content-type']).toMatch(/^image\//);
	expect(headers['content-security-policy']).toContain('sandbox');
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['content-encoding']).toBe('gzip');
	expect(await first.text()).toContain('<svg');
	const plain = await request.get(url, { headers: { 'accept-encoding': 'identity' } });
	expect(plain.headers()['content-encoding']).toBeUndefined();
	expect(await plain.text()).toBe(await first.text());
	const again = await request.get(url, { headers: { 'if-none-match': headers.etag } });
	expect(again.status()).toBe(304);
});
