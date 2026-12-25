import style from '../../contract/style.json' with { type: 'json' };
import type { Accent, Category, Facade, SurfaceKind } from '../data/campus.ts';

/** Цвет: красный, зелёный, синий 0..255 и непрозрачность 0..1. */
export type Color = readonly [number, number, number, number];

export const parse = (hex: string): Color => {
  const v = (i: number): number => parseInt(hex.slice(i, i + 2), 16);
  return [v(1), v(3), v(5), v(7) / 255];
};
export const lerp = (a: Color, b: Color, t: number): Color => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
export const fade = (c: Color, alpha: number): Color => [c[0], c[1], c[2], alpha];
export const css = (c: Color): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${+c[3].toFixed(4)})`;

type Named = Record<
  | 'kerbLine' | 'marking' | 'trackLine' | 'field' | 'fieldStripe' | 'fieldLine' | 'hardCourt' | 'shadow' | 'roof' | 'roofShade' | 'roofEdge' | 'roofDetail'
  | 'equipment' | 'stone' | 'glass' | 'glassLight' | 'windowLit' | 'wallLight' | 'wallShade' | 'crownLight' | 'crownShade' | 'accent' | 'onAccent'
  | 'labelSurface' | 'labelText' | 'veil', Color>;

export interface Palette extends Named {
  readonly isDark: boolean;
  readonly surfaces: Record<SurfaceKind, Color>;
  readonly facades: Record<Facade, Color>;
  readonly frames: Record<Accent, Color>;
  readonly categories: Record<Category, Color>;
  /** Оттенки крон по видам деревьев. */
  readonly crowns: readonly (readonly Color[])[];
  readonly labelEdge: Color | null;
  readonly ui: Record<'surface' | 'border' | 'chip' | 'text' | 'secondary', Color>;
}

/** Цвета приходят из палитры приложения (contract/style.json), здесь их не задают. */
const convert = (value: unknown): unknown => {
  if (typeof value === 'string') return parse(value);
  if (Array.isArray(value)) return value.map(convert);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  return value;
};

export type Theme = 'light' | 'dark';
export const palettes = { light: convert(style.light) as Palette, dark: convert(style.dark) as Palette } satisfies Record<Theme, Palette>;
