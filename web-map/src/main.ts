import dataUrl from './generated/campus.json?url';
import type { RawCampus } from './data/campus.ts';
import { App } from './ui/app.ts';
import { el } from './ui/dom.ts';
import { strings } from './ui/strings.ts';

const root = document.querySelector<HTMLElement>('#app')!, canvas = document.querySelector<HTMLCanvasElement>('#map')!, status = document.querySelector<HTMLElement>('#status')!;
const t = strings[navigator.language.toLowerCase().startsWith('en') ? 'en' : 'ru'];

async function open(): Promise<void> {
  status.replaceChildren(t.loading);
  try {
    const response = await fetch(dataUrl);
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const app = new App(root, canvas, status, await response.json() as RawCampus);
    status.replaceChildren();
    // Для замеров и сравнения с приложением: положение камеры, без данных сверх показанного
    Object.assign(canvas, { view: app.view });
  } catch (error) {
    console.error(error);
    status.replaceChildren(t.failed, el('button', { type: 'button', click: () => void open() }, t.retry));
  }
}

void open();
