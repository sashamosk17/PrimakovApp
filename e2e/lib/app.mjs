import { expect } from '@playwright/test';
import { APP_URL } from '../env.mjs';
import { pace, watch } from './journal.mjs';

/** Приложение рисуется на canvas: работаем через его слой доступности, как экранный диктор. */
export class App {
  static async open(browser, width = 390) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    const page = await context.newPage();
    watch(page, 'app');
    const app = new App(page);
    await app.start();
    return app;
  }

  constructor(page) {
    this.page = page;
    this.taps = 0;
  }

  async start() {
    await this.page.goto(APP_URL);
    const placeholder = this.page.locator('flt-semantics-placeholder');
    await placeholder.waitFor({ state: 'attached', timeout: 40_000 });
    await expect(async () => {
      if (await placeholder.count()) await placeholder.evaluate((el) => el.click());
      expect(await this.page.locator('flt-semantics').count()).toBeGreaterThan(3);
    }).toPass({ timeout: 20_000 });
  }

  text(value) {
    return this.page.locator('flt-semantics', { hasText: value }).or(this.page.locator(`flt-semantics[aria-label*="${value}"]`));
  }

  button(value) {
    return this.page.getByRole('button', { name: value });
  }

  /** Нажатие по центру элемента: у canvas-страницы элементы слоя доступности перекрыты. */
  async tap(locator) {
    const target = (typeof locator === 'string' || locator instanceof RegExp ? this.button(locator) : locator).first();
    await target.waitFor({ state: 'attached' });
    const box = await target.boundingBox();
    if (!box) throw new Error('Элемент не на экране');
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    this.taps += 1;
    await this.page.waitForTimeout(700);
  }

  async type(index, value) {
    const input = this.page.locator('flt-semantics-host input, flt-semantics-host textarea').nth(index);
    await input.click();
    await this.page.keyboard.press('Control+A');
    await this.page.keyboard.insertText(value);
  }

  async login(email, password) {
    await this.type(0, email);
    await this.type(1, password);
    await this.tap('Войти в систему');
  }

  /** Свежий запуск приложения со входом: сценарии не зависят друг от друга. */
  async enter(email, password) {
    await pace('app');
    // Вход каждый раз с нуля: на main перезапуск сам сбрасывает сессию (проверяет отдельный сценарий)
    await this.page.evaluate(() => localStorage.clear());
    await this.start();
    await this.login(email, password);
    await expect(this.button(/^Главная/)).toBeAttached();
    this.taps = 0;
  }

  async tab(name) {
    await this.tap(new RegExp(`^${name}\\s+Вкладка`));
  }

  async back() {
    await this.page.keyboard.press('Escape');
    await this.page.goBack().catch(() => {});
    await this.page.waitForTimeout(500);
  }

  /** bottom — где кончается свободная часть экрана: на вкладках снизу лежит меню. */
  async scrollTo(value, { steps = 12, bottom = 760 } = {}) {
    const target = typeof value === 'string' ? this.text(value) : this.button(value);
    for (let i = 0; i < steps; i += 1) {
      const box = await target.last().boundingBox({ timeout: 300 }).catch(() => null);
      if (box && box.y > 60 && box.y + Math.min(box.height, 40) < bottom) return;
      await this.page.mouse.move(195, 500);
      await this.page.mouse.wheel(0, 350);
      await this.page.waitForTimeout(250);
    }
    throw new Error(`Не найдено прокруткой: ${value}`);
  }

  /** Весь видимый диктору текст экрана: для проверок и карты экранов. */
  async read() {
    return this.page.evaluate(() =>
      [...document.querySelectorAll('flt-semantics')]
        .map((e) => e.getAttribute('aria-label') || (e.querySelector('flt-semantics') ? '' : e.textContent))
        .filter(Boolean).join('\n'));
  }

  async shot(name) {
    await this.page.screenshot({ path: `results/shots/app-${name}.png` });
  }
}
