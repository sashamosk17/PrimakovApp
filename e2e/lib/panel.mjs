import { expect } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD, TARGET } from '../env.mjs';
import { pace, watch } from './journal.mjs';

export class Panel {
  static async open(browser, email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
    if (!password) throw new Error('Задайте пароль администратора в переменной E2E_ADMIN_PASSWORD');
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    watch(page, 'panel');
    // Панель спрашивает подтверждение удаления штатным confirm()
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(TARGET);
    const panel = new Panel(page);
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await page.locator('input[type=password]').waitFor({ state: 'detached' });
    return panel;
  }

  constructor(page) {
    this.page = page;
  }

  async reload() {
    await pace('panel');
    await this.page.reload();
  }

  async section(name) {
    await pace('panel');
    await this.page.getByRole('button', { name }).first().click();
    await this.page.waitForLoadState('networkidle');
  }

  /** Карточка или строка списка с этим заголовком. */
  card(title, selector = 'div.rounded-3xl, tr') {
    return this.page.locator(selector).filter({ hasText: title }).last();
  }

  /** Поле по подписи над ним: подписи в панели не связаны с полями через htmlFor. */
  field(label, scope = this.page) {
    return scope.locator('div').filter({ has: this.page.locator('label', { hasText: label }) }).last()
      .locator('input, textarea, select').first();
  }

  async saved(method, pathPart, action) {
    const [response] = await Promise.all([
      this.page.waitForResponse((r) => r.request().method() === method && r.url().includes(pathPart)),
      action(),
    ]);
    expect(response.status(), `${method} ${pathPart}`).toBeLessThan(300);
    return response.json().catch(() => ({}));
  }

  /** Создаёт учётку и возвращает временный пароль, показанный один раз. */
  async createUser({ firstName, lastName, email, role }) {
    await this.section('Пользователи');
    await this.page.getByRole('button', { name: /Добавить/ }).first().click();
    const form = this.page.locator('form').filter({ has: this.page.locator('input[placeholder="user@primakov.school"]') });
    await form.locator('input[type=text]').nth(0).fill(firstName);
    await form.locator('input[type=text]').nth(1).fill(lastName);
    await form.locator('input[type=email]').fill(email);
    await form.locator('select').first().selectOption(role);
    await this.saved('POST', '/admin/users', () => form.locator('button[type=submit]').click());
    const password = await this.page.locator('[aria-labelledby=temp-password-title] code').innerText();
    await this.page.getByRole('button', { name: 'Готово' }).click();
    return password;
  }

  async userRow(email) {
    await this.section('Пользователи');
    const search = this.page.locator('main form input, form input').first();
    await search.fill(email);
    await search.press('Enter');
    const row = this.page.locator('tr', { hasText: email });
    await expect(row).toHaveCount(1);
    return row;
  }

  async shot(name) {
    await this.page.screenshot({ path: `results/shots/panel-${name}.png` });
  }
}
