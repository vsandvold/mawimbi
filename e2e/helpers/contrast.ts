import type { Page } from '@playwright/test';

/**
 * What can hardly be told from the ground it is on, as "ratio kind text". Reads
 * the colours that the browser worked out, so it knows nothing of pixels: what
 * lies on the picture is compared with the picture's own ground.
 *
 * What cannot be used is left out, as in WCAG 2.
 */
export function findLowContrast(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number];
    const MIN = { text: 4.5, icon: 3, slider: 3, rail: 1.4, button: 1.15 };
    const ON_PICTURE = '.string-mode, .edit-status, .zoom-controls';
    const OFF = ':disabled, [data-disabled], [aria-disabled="true"], [inert]';
    const FILLED = ['default', 'destructive', 'secondary'];

    const context = Object.assign(document.createElement('canvas'), {
      width: 1,
      height: 1,
    }).getContext('2d', { willReadFrequently: true })!;
    // Also for `oklch` and `color-mix`, which come back as they were written.
    const read = (color: string): Rgba => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: Rgba, ground: Rgba): Rgba => {
      const mix = (i: number) => top[i] * top[3] + ground[i] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const picture = read(
      getComputedStyle(document.documentElement).getPropertyValue('--picture'),
    );
    const luminance = (color: Rgba) => {
      const [r, g, b] = color.map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const groundOf = (element: Element | null): Rgba => {
      if (!element) return [255, 255, 255, 1];
      const own = read(getComputedStyle(element).backgroundColor);
      if (own[3] === 1) return own;
      if (element.matches(ON_PICTURE)) return over(own, picture);
      return over(own, groundOf(element.parentElement));
    };
    const contrast = (color: string, ground: Rgba) => {
      const [light, dark] = [over(read(color), ground), ground]
        .map(luminance)
        .sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
    };

    const found = new Set<string>();
    const check = (element: Element, kind: keyof typeof MIN, ratio: number) => {
      if (ratio >= MIN[kind]) return;
      const named = element.closest('[title], [aria-label], [role]');
      const name =
        element.textContent?.trim() ||
        named?.getAttribute('title') ||
        named?.getAttribute('aria-label') ||
        element.getAttribute('class');
      found.add(`${ratio.toFixed(2)} ${kind} "${name?.slice(0, 40)}"`);
    };

    for (const element of document.querySelectorAll('body *')) {
      const { width, height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const isShown = width > 1 && height > 1 && style.visibility !== 'hidden';
      if (!isShown || element.closest(OFF)) continue;
      const ground = groundOf(element);
      const behind = groundOf(element.parentElement);
      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
      );
      if (hasText) check(element, 'text', contrast(style.color, ground));
      if (element.tagName === 'svg')
        check(element, 'icon', contrast(style.color, ground));

      const slot = element.getAttribute('data-slot');
      const row = groundOf(element.closest('[data-slot="slider"]'));
      if (slot === 'slider-track')
        check(element, 'rail', contrast(style.backgroundColor, behind));
      if (slot === 'slider-range')
        check(element, 'slider', contrast(style.backgroundColor, row));
      if (slot === 'slider-thumb')
        check(
          element,
          'slider',
          Math.max(
            contrast(style.backgroundColor, row),
            contrast(style.borderTopColor, row),
          ),
        );
      const isFilled =
        slot === 'button' &&
        FILLED.includes(element.getAttribute('data-variant')!) &&
        read(style.backgroundColor)[3] > 0;
      if (isFilled)
        check(element, 'button', contrast(style.backgroundColor, behind));
    }
    return [...found];
  });
}
