import { icons, type Icon } from '../styles/icons.ts';

type Child = Node | string | false | null | undefined;

/** Собирает элемент. Текст всегда вставляется как текст, разметка из данных невозможна. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string | boolean | (() => void)> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') node.addEventListener(name, value);
    else if (value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}

export function icon(name: Icon, className = ''): SVGSVGElement {
  const space = 'http://www.w3.org/2000/svg', svg = document.createElementNS(space, 'svg'), path = document.createElementNS(space, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}
