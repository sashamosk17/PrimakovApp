import type { Padding } from '../camera/camera.ts';
import { Campus, type CampusObject, type Language, type RawCampus } from '../data/campus.ts';
import { searchCampus } from '../data/search.ts';
import { rect, type Rect } from '../geometry/geometry.ts';
import type { Icon } from '../styles/icons.ts';
import { css, fade, palettes, type Theme } from '../styles/palette.ts';
import { el, icon } from './dom.ts';
import { MapView } from './map-view.ts';
import { strings } from './strings.ts';

const wideFrom = 840, edge = 12, themeKey = 'campus-theme';

const storedTheme = (): Theme | null => {
  try { const value = localStorage.getItem(themeKey); return value === 'dark' || value === 'light' ? value : null; } catch { return null; }
};

/** Экран карты: поиск, карточка, кнопки. Состояние — выбранный объект, запрос, тема и подписи. */
export class App {
  readonly #root: HTMLElement;
  readonly #canvas: HTMLCanvasElement;
  readonly #status: HTMLElement;
  readonly #campus: Campus;
  readonly #language: Language;
  readonly #view: MapView;
  readonly #header = el('header', { class: 'search surface' });
  readonly #input: HTMLInputElement;
  readonly #clear: HTMLButtonElement;
  readonly #results = el('ul', { class: 'results surface', id: 'results', hidden: true });
  readonly #card = el('section', { class: 'card surface', hidden: true, 'aria-live': 'polite' });
  readonly #controls = el('div', { class: 'controls surface' });
  readonly #notice: HTMLElement;
  readonly #system = matchMedia('(prefers-color-scheme: dark)');
  #theme: Theme;
  #selectedId: string | null = null;
  #showLabels = true;

  constructor(root: HTMLElement, canvas: HTMLCanvasElement, status: HTMLElement, raw: RawCampus) {
    this.#root = root;
    this.#canvas = canvas;
    this.#status = status;
    this.#campus = new Campus(raw);
    this.#language = navigator.language.toLowerCase().startsWith('en') ? 'en' : 'ru';
    this.#theme = storedTheme() ?? (this.#system.matches ? 'dark' : 'light');
    const t = this.#strings;
    document.documentElement.lang = this.#language;
    document.title = t.title;
    canvas.setAttribute('aria-label', t.map);

    this.#input = el('input', { type: 'search', placeholder: t.search, 'aria-label': t.search, 'aria-controls': 'results', autocomplete: 'off', enterkeyhint: 'search', maxlength: '80' });
    this.#clear = el('button', { type: 'button', class: 'icon', 'aria-label': t.clear, hidden: true, click: () => this.#closeSearch() }, icon('close'));
    this.#header.append(icon('search', 'lead'), this.#input, this.#clear);
    this.#results.setAttribute('aria-label', t.results);
    this.#notice = el('footer', { class: 'notice surface' }, el('strong', {}, t.demo), ` ${t.credit} ${this.#campus.attribution}`);
    root.append(this.#header, this.#results, this.#card, this.#notice, this.#controls);

    this.#applyTheme();
    this.#renderControls();
    const padding = this.#paddings();
    this.#view = new MapView(canvas, raw, this.#campus, { theme: this.#theme, language: this.#language, selectedId: null, showLabels: true, obstacles: this.#obstacles(), ...padding }, id => this.select(id), () => {
      status.replaceChildren(t.holes, el('button', { type: 'button', click: () => { status.replaceChildren(); this.#view.retry(); } }, t.retry));
    });

    this.#input.addEventListener('input', () => this.#renderResults());
    this.#input.addEventListener('focus', () => this.#renderResults());
    root.addEventListener('keydown', e => this.#onKey(e));
    canvas.addEventListener('pointerdown', () => { this.#results.hidden = true; this.#input.blur(); });
    this.#system.addEventListener('change', e => { if (!storedTheme()) this.#setTheme(e.matches ? 'dark' : 'light'); });
    addEventListener('hashchange', () => this.#openHash());
    new ResizeObserver(() => this.#layout()).observe(root);
    this.#openHash();
    void document.fonts?.load('600 12px Inter', 'Кампус').then(() => this.#view.refreshText());
  }

  get view(): MapView { return this.#view; }
  get #strings() { return strings[this.#language]; }
  get #isWide(): boolean { return this.#root.clientWidth >= wideFrom; }

  select(id: string | null): void {
    const object = this.#campus.object(id), hadFocus = this.#card.contains(document.activeElement);
    this.#selectedId = object?.id ?? null;
    this.#results.hidden = true;
    if (object) this.#renderCard(object);
    this.#card.hidden = !object;
    // Кнопка под фокусом исчезла вместе с прежней карточкой: клавиатура осталась бы нигде
    if (hadFocus) (object ? this.#card.querySelector('button') : this.#canvas)?.focus({ preventScroll: true });
    this.#root.classList.toggle('has-card', !!object);
    history.replaceState(null, '', object ? `#${object.id}` : location.pathname + location.search);
    this.#layout();
  }

  /** Ссылка вида #stadium открывает объект. Неизвестное имя ничего не делает. */
  #openHash(): void {
    const id = location.hash.slice(1);
    if (this.#campus.object(id) && id !== this.#selectedId) this.select(id);
  }

  // ——— Место на экране ———

  #rectOf(node: HTMLElement): Rect | null {
    if (node.hidden || !node.offsetWidth) return null;
    return rect(node.offsetLeft, node.offsetTop, node.offsetLeft + node.offsetWidth, node.offsetTop + node.offsetHeight);
  }

  #obstacles(): Rect[] {
    return [this.#header, this.#card, this.#controls, this.#notice].map(n => this.#rectOf(n)).filter(r => r !== null);
  }

  #paddings(): { homePadding: Padding; focusPadding: Padding } {
    const header = this.#header.offsetTop + this.#header.offsetHeight, card = this.#card.hidden ? 0 : this.#card.offsetHeight, bottom = edge;
    return {
      homePadding: { left: 12, top: header + 28, right: 12, bottom: bottom + 34 },
      focusPadding: this.#isWide ? { left: this.#header.offsetWidth + edge, top: header / 2, right: 0, bottom: 0 } : { left: 0, top: header, right: 0, bottom: bottom + card },
    };
  }

  #layout(): void {
    this.#root.style.setProperty('--card', `${this.#card.hidden || this.#isWide ? 0 : this.#card.offsetHeight + 8}px`);
    this.#view.set({ selectedId: this.#selectedId, obstacles: this.#obstacles(), ...this.#paddings() });
  }

  // ——— Части экрана ———

  #applyTheme(): void {
    const { ui, accent, isDark } = palettes[this.#theme], { style } = document.documentElement;
    document.documentElement.dataset['theme'] = this.#theme;
    style.colorScheme = isDark ? 'dark' : 'light';
    for (const [name, color] of Object.entries({ ...ui, accent, terrain: palettes[this.#theme].surfaces.wild })) style.setProperty(`--${name}`, css(color));
  }

  #setTheme(theme: Theme): void {
    this.#theme = theme;
    this.#applyTheme();
    this.#keepFocus(this.#controls, () => this.#renderControls());
    const object = this.#campus.object(this.#selectedId);
    if (object) this.#keepFocus(this.#card, () => this.#renderCard(object));
    // Новая тема рисуется с начала: прежнее сообщение о дырах к ней не относится
    this.#status.replaceChildren();
    this.#view.set({ theme });
  }

  /** Кнопки создаются заново: фокус переходит на ту, что встала на место прежней. */
  #keepFocus(box: HTMLElement, render: () => void): void {
    const at = [...box.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    render();
    if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }

  #renderControls(): void {
    const t = this.#strings, isDark = this.#theme === 'dark';
    const button = (name: Icon, label: string, onClick: () => void, pressed?: boolean): HTMLButtonElement =>
      el('button', { type: 'button', class: 'icon', 'aria-label': label, title: label, click: onClick, ...(pressed !== undefined && { 'aria-pressed': String(pressed) }) }, icon(name));
    this.#controls.replaceChildren(
      button(isDark ? 'sun' : 'moon', isDark ? t.light : t.dark, () => {
        try { localStorage.setItem(themeKey, isDark ? 'light' : 'dark'); } catch { /* хранилище запрещено: тема действует до закрытия страницы */ }
        this.#setTheme(isDark ? 'light' : 'dark');
      }),
      button('labels', t.labels, () => { this.#showLabels = !this.#showLabels; this.#view.set({ showLabels: this.#showLabels }); this.#keepFocus(this.#controls, () => this.#renderControls()); }, this.#showLabels),
      button('plus', t.zoomIn, () => this.#view.zoomBy(1.7)),
      button('minus', t.zoomOut, () => this.#view.zoomBy(1 / 1.7)),
      button('overview', t.overview, () => { this.#view.showAll(); this.select(null); }),
    );
  }

  #badge(object: CampusObject): HTMLElement {
    const color = palettes[this.#theme].categories[object.category], node = el('span', { class: 'badge' }, icon(object.category as Icon));
    node.style.color = css(color);
    node.style.background = css(fade(color, 0.14));
    return node;
  }

  #renderCard(object: CampusObject): void {
    const t = this.#strings, language = this.#language, parent = this.#campus.object(object.parent);
    const pills = (objects: readonly CampusObject[]): HTMLElement => el('div', { class: 'pills' }, ...objects.map(o => {
      const mark = icon(o.category as Icon);
      mark.style.color = css(palettes[this.#theme].categories[o.category]);
      return el('button', { type: 'button', class: 'pill', click: () => this.select(o.id) }, mark, o.short[language], icon('next', 'next'));
    }));
    const blocks = this.#campus.childrenOf(object.id), neighbours = this.#campus.neighboursOf(object);
    this.#card.replaceChildren(
      el('div', { class: 'head' }, this.#badge(object),
        el('div', { class: 'names' }, el('h2', {}, object.name[language]), el('p', {}, t.categories[object.category])),
        el('button', { type: 'button', class: 'icon', 'aria-label': t.close, click: () => this.select(null) }, icon('close'))),
      el('div', { class: 'body' },
        object.about && el('p', {}, object.about[language]),
        object.features.length > 0 && el('p', {}, el('small', {}, t.inside), object.features.map(f => f[language]).join(' · ')),
        blocks.length > 0 && pills(blocks),
        neighbours.length > 0 && el('small', {}, t.complex), neighbours.length > 0 && pills(neighbours),
        parent && el('button', { type: 'button', class: 'parent', click: () => this.select(parent.id) }, icon('up'), parent.name[language])),
    );
  }

  // ——— Поиск ———

  #renderResults(): void {
    const { value } = this.#input, language = this.#language, hits = searchCampus(this.#campus, value);
    this.#clear.hidden = !value;
    this.#results.hidden = false;
    this.#results.replaceChildren(...(hits.length ? hits.map(({ object, reason }) => el('li', {},
      el('button', { type: 'button', click: () => this.#pick(object) }, this.#badge(object),
        el('span', {}, object.name[language], el('small', {}, reason?.[language] ?? this.#strings.categories[object.category]))))) : [el('li', { class: 'empty' }, this.#strings.nothing)]));
  }

  #pick(object: CampusObject): void {
    this.#closeSearch();
    this.select(object.id);
    this.#card.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  #closeSearch(): void {
    this.#input.value = '';
    this.#clear.hidden = true;
    this.#results.hidden = true;
  }

  #onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (!this.#results.hidden) this.#closeSearch(); else this.select(null);
      return;
    }
    if (this.#results.hidden || !this.#header.contains(e.target as Node) && !this.#results.contains(e.target as Node)) return;
    const buttons = [...this.#results.querySelectorAll('button')], at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Enter' && e.target === this.#input && this.#input.value.trim()) buttons[0]?.click();
    else if (e.key === 'ArrowDown') buttons[Math.min(at + 1, buttons.length - 1)]?.focus();
    else if (e.key === 'ArrowUp') (at > 0 ? buttons[at - 1] : this.#input)?.focus();
    else return;
    e.preventDefault();
  }
}
