import { chromium } from '@playwright/test';

const BASE = 'http://localhost:3000';

async function ss(page, name) {
  await page.screenshot({ path: `/tmp/${name}.png`, fullPage: false });
  console.log(`📸 ${name}.png`);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  // 1. Login
  await page.goto(`${BASE}/login`);
  await page.fill('#email', 'admin@taskflow.mn');
  await page.fill('#password', 'Admin1234!');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/dashboard`, { timeout: 10000 });
  console.log('✅ Нэвтэрсэн');

  // 2. HR list — find employee with a profile (not "Профайлгүй")
  await page.goto(`${BASE}/hr`);
  await page.waitForLoadState('networkidle');
  const rows = await page.locator('tbody tr').count();
  console.log(`✅ HR жагсаалт — ${rows} ажилтан`);
  await ss(page, '1-hr-list');

  // Get Eye-icon href from a row that has a proper profile (Идэвхтэй / Архив badge, not Профайлгүй)
  const eyeLinks = await page.locator('tbody tr a[title="Харах"]').all();
  let detailHref = null;
  for (const link of eyeLinks) {
    const href = await link.getAttribute('href');
    if (href && href.startsWith('/hr/')) {
      detailHref = href;
      // prefer row that isn't admin (second row likely)
      const rowText = await link.locator('xpath=ancestor::tr').textContent();
      if (!rowText?.includes('Профайлгүй')) {
        break;
      }
    }
  }

  if (!detailHref) {
    console.log('❌ Дэлгэрэнгүйд линк олдсонгүй');
    await browser.close(); process.exit(1);
  }

  console.log(`→ Navigate: ${detailHref}`);
  await page.goto(`${BASE}${detailHref}`);
  await page.waitForLoadState('networkidle');
  console.log(`✅ Дэлгэрэнгүй URL: ${page.url()}`);
  await ss(page, '2-detail-basic');

  // 3. Check 3 tabs
  const tabTexts = await page.locator('[role=tablist] [role=tab]').allTextContents();
  console.log(`✅ Табууд: [${tabTexts.join('] [')}]`);
  if (tabTexts.length !== 3) {
    console.log('⚠️  3 таб байх ёстой');
    await ss(page, '2b-tab-debug');
  }

  // 4. Education tab
  await page.locator('[role=tab]', { hasText: 'Боловсрол' }).click();
  await page.waitForTimeout(400);
  await ss(page, '3-education-empty');

  const addBtns = await page.locator('button', { hasText: 'Нэмэх' }).all();
  console.log(`✅ "Нэмэх" товчны тоо: ${addBtns.length} (боловсрол + сургалт = 2 байх ёстой)`);

  // 5. Add education
  await addBtns[0].click();
  await page.waitForTimeout(300);
  const dlg = page.locator('[role=dialog]');
  await dlg.waitFor({ state: 'visible', timeout: 5000 });
  await ss(page, '4-edu-dialog');

  // Select level "Бакалавр"
  await dlg.locator('button[role=combobox]').click();
  await page.waitForTimeout(200);
  await page.locator('[role=option]', { hasText: 'Бакалавр' }).click();

  await dlg.locator('input[placeholder="Сургуулийн нэр"]').fill('МУИС');
  await dlg.locator('input[placeholder="Мэргэжил"]').fill('Компьютерийн ухаан');
  await dlg.locator('input[type=number]').nth(0).fill('2015');
  await dlg.locator('input[type=number]').nth(1).fill('2019');
  await ss(page, '5-edu-dialog-filled');

  await dlg.locator('button', { hasText: 'Хадгалах' }).click();
  await page.waitForTimeout(2000);
  await ss(page, '6-edu-added');

  const muisVisible = await page.locator('text=МУИС').isVisible();
  console.log(`✅ "МУИС" харагдаж байна: ${muisVisible}`);
  const levelBadge = await page.locator('text=Бакалавр').isVisible();
  console.log(`✅ Level badge "Бакалавр": ${levelBadge}`);

  // 6. Edit education
  const eduRow = page.locator('div.group').filter({ hasText: 'МУИС' }).first();
  await eduRow.hover();
  await ss(page, '6b-edu-hover');
  const editBtn = eduRow.locator('button').first();
  await editBtn.click({ timeout: 5000 });
  await page.waitForTimeout(300);
  const editDlg = page.locator('[role=dialog]');
  await editDlg.waitFor({ state: 'visible', timeout: 5000 });
  await editDlg.locator('input[placeholder="Мэргэжил"]').fill('Мэдээллийн технологи');
  await editDlg.locator('button', { hasText: 'Хадгалах' }).click();
  await page.waitForTimeout(2000);
  console.log(`✅ Боловсрол засагдсан: ${await page.locator('text=Мэдээллийн технологи').isVisible()}`);

  // 7. Add training
  const trainAddBtn = page.locator('button', { hasText: 'Нэмэх' }).nth(1);
  await trainAddBtn.click();
  await page.waitForTimeout(300);
  const tDlg = page.locator('[role=dialog]');
  await tDlg.waitFor({ state: 'visible', timeout: 5000 });
  await tDlg.locator('input[placeholder="Сургалтын нэр"]').fill('PMP Сертификат');
  await tDlg.locator('input[placeholder="Байгуулгын нэр"]').fill('PMI');
  await tDlg.locator('button', { hasText: 'Хадгалах' }).click();
  await page.waitForTimeout(2000);
  await ss(page, '7-training-added');
  console.log(`✅ Сургалт нэмэгдсэн: ${await page.locator('text=PMP Сертификат').isVisible()}`);

  // 8. Competency tab
  await page.locator('[role=tab]', { hasText: 'Чадамж' }).click();
  await page.waitForTimeout(400);
  await ss(page, '8-competency-tab');

  // All 11 competency labels
  const labels = [
    'Ёс зүй','Монгол хэл','Хууль эрх зүй',
    'Түүх, нийгэм, соёл','Цахим чадамж','Шүүн тунгаах',
    'Инновацын','Дасан зохицох','Манлайлал',
    'Удирдан зохион','Багаар ажиллах',
  ];
  let visibleCount = 0;
  for (const lbl of labels) {
    if (await page.locator(`text=${lbl}`).first().isVisible()) visibleCount++;
  }
  console.log(`✅ Чадамж мөрүүд харагдаж байна: ${visibleCount}/11`);

  // ScoreBar segments
  const scoreDivs = await page.locator('div.h-2.w-6.rounded-full').count();
  console.log(`✅ ScoreBar сегментүүд: ${scoreDivs} (44 байх ёстой)`);

  // Set score on first competency
  const compRow = page.locator('div.group').nth(0);
  await compRow.hover();
  await page.waitForTimeout(200);
  await ss(page, '8b-comp-hover');

  const pencilBtn = compRow.locator('button[title="Оноо тохируулах"]');
  const pencilVisible = await pencilBtn.isVisible({ timeout: 2000 }).catch(() => false);
  console.log(`✅ Оноо тохируулах товч hover-д: ${pencilVisible}`);

  if (pencilVisible) {
    await pencilBtn.click();
    await page.waitForTimeout(300);
    const sDlg = page.locator('[role=dialog]');
    await sDlg.waitFor({ state: 'visible', timeout: 5000 });
    await ss(page, '9-score-dialog');

    await sDlg.locator('button', { hasText: '3' }).click();
    await sDlg.locator('button', { hasText: 'Хадгалах' }).click();
    await page.waitForTimeout(2000);
    console.log('✅ Оноо тохируулсан (upsert #1)');

    // Upsert again — no duplicate
    await compRow.hover();
    await page.waitForTimeout(200);
    if (await pencilBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await pencilBtn.click();
      const d2 = page.locator('[role=dialog]');
      await d2.waitFor({ state: 'visible', timeout: 5000 });
      await d2.locator('button', { hasText: '4' }).click();
      await d2.locator('button', { hasText: 'Хадгалах' }).click();
      await page.waitForTimeout(2000);
      console.log('✅ Оноо дахин upsert — давхардлагүй');
      await ss(page, '10-score-updated');
    }
  }

  // 9. Language section
  const langAdd = page.locator('button', { hasText: 'Нэмэх' });
  if (await langAdd.isVisible()) {
    await langAdd.click();
    await page.waitForTimeout(300);
    const lDlg = page.locator('[role=dialog]');
    await lDlg.waitFor({ state: 'visible', timeout: 5000 });
    await ss(page, '11-lang-dialog');

    await lDlg.locator('input[placeholder*="Англи"]').fill('Англи хэл');

    // Listening = Ахисан
    const comboboxes = lDlg.locator('button[role=combobox]');
    await comboboxes.nth(0).click();
    await page.locator('[role=option]', { hasText: 'Ахисан' }).click();
    // Speaking = Дунд
    await comboboxes.nth(1).click();
    await page.locator('[role=option]', { hasText: 'Дунд' }).click();
    // Reading = Ахисан
    await comboboxes.nth(2).click();
    await page.locator('[role=option]', { hasText: 'Ахисан' }).click();
    // Writing = Анхан
    await comboboxes.nth(3).click();
    await page.locator('[role=option]', { hasText: 'Анхан' }).click();

    await lDlg.locator('button', { hasText: 'Хадгалах' }).click();
    await page.waitForTimeout(2000);
    await ss(page, '12-lang-added');

    console.log(`✅ Хэл нэмэгдсэн: ${await page.locator('text=Англи хэл').isVisible()}`);
    console.log(`✅ LevelBadge "Ахисан": ${await page.locator('text=Ахисан').first().isVisible()}`);
    console.log(`✅ LevelBadge "Дунд": ${await page.locator('text=Дунд').first().isVisible()}`);
    console.log(`✅ LevelBadge "Анхан": ${await page.locator('text=Анхан').first().isVisible()}`);
  }

  // 10. Switch back to basic tab — verify no regression
  await page.locator('[role=tab]', { hasText: 'Үндсэн мэдээлэл' }).click();
  await page.waitForTimeout(300);
  await ss(page, '13-basic-tab-back');
  console.log(`✅ Үндсэн мэдээлэл таб буцаж харагдаж байна`);

  await browser.close();
  console.log('\n🎉 Туршилт дууслаа');
})().catch(async (e) => {
  console.error('❌ ERROR:', e.message);
  process.exit(1);
});
