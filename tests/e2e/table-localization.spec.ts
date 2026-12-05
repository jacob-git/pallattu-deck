import { expect, test } from '@playwright/test';

const demo = 'http://127.0.0.1:4173/';

test('Arabic labels and number formatting work with RTL navigation, pagination, and edit recovery', async ({ page }) => {
  await page.goto(demo);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'localized-table';
    host.lang = 'ar-EG';
    host.style.cssText = 'width:320px;height:320px;margin:16px';
    document.body.prepend(host);
    let rejectNextEdit = true;
    new PallattuTable(host, {
      rows: [{ id: 1, name: 'الرياض', amount: 1234 }, { id: 2, name: 'جدة', amount: 1000 }],
      columns: [
        { key: 'name', label: 'المدينة', width: 130 },
        { key: 'amount', label: 'المبلغ', width: 120, valueFormat: 'number', editor: 'number' },
        { key: 'id', label: 'المعرّف', width: 120 },
      ],
      editable: true,
      findable: true,
      virtualizeColumns: true,
      async onBeforeEditCommit() {
        if (rejectNextEdit) {
          rejectNextEdit = false;
          throw new Error('رفض المضيف الحفظ');
        }
      },
      pagination: { pageSize: 1, pageSizeOptions: [1, 2] },
      dir: 'rtl',
      locale: 'ar-EG',
      messages: {
        gridLabel: 'جدول المدن',
        rowCount: count => `عدد الصفوف: ${count}`,
        rowsPerPage: 'عدد الصفوف في الصفحة',
        paginationSummary: (_from, _to, _total, current, pages) => `الصفحة ${current} من ${pages}`,
        previousPage: 'السابق',
        nextPage: 'التالي',
        editCell: name => `تحرير ${name}`,
        editFailed: message => `فشل التعديل: ${message}`,
        retry: 'إعادة المحاولة',
        dismiss: 'إغلاق',
        findLabel: 'البحث في النتائج',
        findPosition: (index, total) => `النتيجة ${index} من ${total}`,
        columns: 'الأعمدة',
        fitToContent: 'ملاءمة المحتوى',
      },
    });
  });
  const host = page.locator('#localized-table');
  const root = host.locator('.pt-table-root');
  const grid = host.getByRole('grid', { name: 'جدول المدن' });
  const location = grid.getByRole('gridcell', { name: 'الرياض' });
  const amount = grid.getByRole('gridcell', { name: '١٬٢٣٤' });
  await expect(root).toHaveAttribute('dir', 'rtl');
  await expect(host.getByLabel('عدد الصفوف في الصفحة')).toBeVisible();
  await expect(host.getByText('الصفحة ١ من ٢')).toBeVisible();
  await host.getByRole('button', { name: 'التالي' }).press('Enter');
  await expect(host.getByText('الصفحة ٢ من ٢')).toBeVisible();
  const previous = host.getByRole('button', { name: 'السابق' });
  await expect(previous).toBeFocused();
  await previous.press('Enter');
  await expect(host.getByText('الصفحة ١ من ٢')).toBeVisible();
  await host.getByText('الأعمدة', { exact: true }).press('Enter');
  await expect(host.getByRole('button', { name: 'ملاءمة المحتوى' })).toBeVisible();
  await host.getByText('الأعمدة', { exact: true }).press('Enter');

  const find = host.getByRole('searchbox', { name: 'البحث في النتائج' });
  await find.fill('الرياض');
  await expect(host.getByText('النتيجة ١ من ١')).toBeVisible();
  await find.press('Escape');
  await expect(grid).toBeFocused();
  await grid.press('ArrowDown');
  expect((await location.boundingBox())!.x).toBeGreaterThan((await amount.boundingBox())!.x);
  await grid.press('ArrowLeft');
  await grid.press('F2');
  const editor = grid.getByRole('spinbutton', { name: 'تحرير المبلغ' });
  await expect(editor).toBeFocused();
  await editor.fill('900');
  await editor.press('Enter');
  const alert = host.getByRole('alert');
  await expect(alert).toContainText('فشل التعديل: رفض المضيف الحفظ');
  await expect(alert.getByRole('button', { name: 'إغلاق' })).toBeVisible();
  await expect(amount).toHaveText('١٬٢٣٤');
  await alert.getByRole('button', { name: 'إعادة المحاولة' }).press('Enter');
  await expect(alert).toBeHidden();
  await expect(grid).toBeFocused();
  await expect(grid.getByRole('gridcell', { name: '٩٠٠' })).toBeVisible();
});

test('remote loading and retry use localized status messages and return focus to the grid', async ({ page }) => {
  await page.goto(demo);
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'localized-remote-table';
    host.style.height = '220px';
    document.body.prepend(host);
    let attempt = 0;
    new PallattuTable(host, {
      rows: [],
      columns: [{ key: 'city', label: 'المدينة' }],
      dir: 'rtl',
      locale: 'ar-EG',
      messages: {
        gridLabel: 'نتائج المدن',
        loadingRows: 'جارٍ تحميل الصفوف',
        remoteError: error => `تعذّر تحميل الصفوف: ${error}`,
        retry: 'إعادة التحميل',
      },
      remoteRowSource: {
        async getRows() {
          if (attempt++ === 0) {
            await new Promise<void>(resolve => window.addEventListener('finish-first-load', () => resolve(), { once: true }));
            throw new Error('انقطع الاتصال');
          }
          return { rows: [{ city: 'الرياض' }], totalRows: 1 };
        },
      },
    });
  });
  const table = page.locator('#localized-remote-table');
  await expect(table.getByRole('status')).toHaveText('جارٍ تحميل الصفوف');
  await page.evaluate(() => window.dispatchEvent(new Event('finish-first-load')));
  await expect(table.getByRole('status').filter({ hasText: 'انقطع الاتصال' })).toContainText('تعذّر تحميل الصفوف: انقطع الاتصال');
  await table.getByRole('button', { name: 'إعادة التحميل' }).press('Enter');
  const grid = table.getByRole('grid', { name: 'نتائج المدن' });
  await expect(grid).toBeFocused();
  await expect(grid.getByRole('gridcell', { name: 'الرياض' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'إعادة التحميل' })).toBeHidden();
});
