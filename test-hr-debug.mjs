import { chromium } from '@playwright/test';

const BASE = 'http://localhost:3000';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  // Capture console errors
  page.on('console', msg => {
    if (msg.type() === 'error') console.log('CONSOLE ERROR:', msg.text());
  });
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

  await page.goto(`${BASE}/login`);
  await page.fill('#email', 'admin@taskflow.mn');
  await page.fill('#password', 'Admin1234!');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/dashboard`, { timeout: 10000 });

  await page.goto(`${BASE}/hr/cc9f6c41-788e-4136-bfea-6d938d1905e6`);
  await page.waitForLoadState('networkidle');

  await page.locator('[role=tab]', { hasText: 'Боловсрол' }).click();
  await page.waitForTimeout(500);

  await page.locator('button', { hasText: 'Нэмэх' }).first().click();
  await page.waitForTimeout(1000);

  // Get error overlay text if present
  const errorOverlay = page.locator('[data-nextjs-dialog="true"]');
  if (await errorOverlay.isVisible({ timeout: 2000 }).catch(() => false)) {
    const errorText = await errorOverlay.textContent();
    console.log('\n=== NEXT.JS ERROR OVERLAY ===');
    console.log(errorText?.slice(0, 2000));
  }

  await page.screenshot({ path: '/tmp/debug-error.png' });
  console.log('📸 debug-error.png');

  await browser.close();
})().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
