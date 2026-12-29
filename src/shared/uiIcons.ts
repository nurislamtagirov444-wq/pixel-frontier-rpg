// src/shared/uiIcons.ts
// Единый контракт 24 пиксельных иконок 16x16 из public/assets/ui_icons.png (384x16 RGBA).

export const UI_ICON_INDEX = {
  bag: 0,
  anvil: 1,
  star: 2,
  coin: 3,
  energy: 4,
  sun: 5,
  moon: 6,
  sound_on: 7,
  sound_off: 8,
  music_on: 9,
  music_off: 10,
  heart_full: 11,
  heart_empty: 12,
  gift: 13,
  quest_scroll: 14,
  pickaxe: 15,
  scales: 16,
  house: 17,
  rod: 18,
  sword: 19,
  trophy: 20,
  save: 21,
  world_map: 22,
  close_x: 23,
} as const;

export type UiIconName = keyof typeof UI_ICON_INDEX;

export const UI_ICON_COUNT = 24;

/** Возвращает inline HTML-элемент с пиксельной иконкой из ui_icons.png (без Unicode-эмодзи). */
export function uiIcon(name: UiIconName, sizePx = 16): string {
  const index = UI_ICON_INDEX[name];
  const sheetWidth = UI_ICON_COUNT * sizePx;
  const offsetX = index * sizePx;
  return `<span class="pf-ui-icon" aria-hidden="true" style="display:inline-block;width:${sizePx}px;height:${sizePx}px;vertical-align:middle;flex-shrink:0;background-image:url('./assets/ui_icons.png');background-repeat:no-repeat;background-size:${sheetWidth}px ${sizePx}px;background-position:-${offsetX}px 0;image-rendering:pixelated"></span>`;
}
