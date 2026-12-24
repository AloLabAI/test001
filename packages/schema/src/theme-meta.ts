import type { ThemeId } from './project.ts';

export type ThemePolarity = 'light' | 'dark';

export interface ThemeMetadata {
  id: ThemeId;
  label: string;
  polarity: ThemePolarity;
}

/**
 * Single source of truth for all studio themes, display labels, and light/dark polarity.
 */
export const THEME_CATALOG: readonly ThemeMetadata[] = [
  { id: 'light', label: '浅色杂志 (light)', polarity: 'light' },
  { id: 'dark', label: '深色经典 (dark)', polarity: 'dark' },
  { id: 'tech-dark', label: '科技暗青 (tech-dark)', polarity: 'dark' },
  { id: 'creator-warm', label: '知识暖调 (creator-warm)', polarity: 'light' },
  { id: 'tech-light', label: '极简冷白科技 (tech-light)', polarity: 'light' },
  { id: 'warm-cream', label: '暖奶油书桌风 (warm-cream)', polarity: 'light' },
  { id: 'espresso-amber', label: '胶片夜灯暖咖 (espresso-amber)', polarity: 'dark' },
  { id: 'studio-obsidian', label: '深空暗夜发布会 (studio-obsidian)', polarity: 'dark' },
  { id: 'matte-charcoal', label: '阳极氧化炭黑 (matte-charcoal)', polarity: 'dark' },
  { id: 'smoked-ember', label: '烟熏玻璃暖光 (smoked-ember)', polarity: 'dark' },
] as const;

export const LIGHT_THEME_IDS: readonly ThemeId[] = THEME_CATALOG.filter(
  (item) => item.polarity === 'light',
).map((item) => item.id);

const LIGHT_THEME_SET = new Set<string>(LIGHT_THEME_IDS);

export function isLightThemeId(id: string): boolean {
  return LIGHT_THEME_SET.has(id);
}
