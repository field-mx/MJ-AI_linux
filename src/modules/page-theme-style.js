import {defaultPageTheme, savedPageTheme} from './work-page-theme.js';
import {deriveDockTheme} from './theme-contrast.js';

const widths = {compact: 980, standard: 1240, wide: 1520};
const fonts = {
  sans: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: 'Georgia, "Songti SC", SimSun, serif',
  mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace'
};
const shadows = {
  none: 'none',
  soft: '0 3px 16px #172c2210',
  medium: '0 5px 22px #172c2226',
  strong: '0 8px 26px #172c223d'
};

export function applyWorkPageTheme(root, config) {
  const theme = savedPageTheme(config);
  const {canvasWidth, colors, backgroundImage, typography, frame, layout} = theme || defaultPageTheme();
  const tokens = {
    '--work-canvas-width': widths[canvasWidth] + 'px',
    '--work-page-bg': colors.pageBg,
    '--work-gradient-to': colors.pageGradientTo,
    '--work-gradient-angle': colors.pageGradientAngle + 'deg',
    '--work-surface': colors.surfaceBg,
    '--work-surface-opacity': colors.surfaceOpacity * 100 + '%',
    '--work-surface-blur': colors.surfaceBlur + 'px',
    '--work-primary': colors.primary,
    '--work-primary-ink': deriveDockTheme(colors.pageBg, colors.primary)['--dock-accent-ink'],
    '--work-text': colors.text,
    '--work-muted': colors.muted,
    '--work-image-blur': backgroundImage.blur + 'px',
    '--work-image-overlay': backgroundImage.overlayOpacity * 100 + '%',
    '--work-image': backgroundImage.url ? 'url("' + backgroundImage.url + '")' : 'none',
    '--work-font': fonts[typography.fontFamily],
    '--work-radius': frame.radius + 'px',
    '--work-gap': frame.gap + 'px',
    '--work-shadow': shadows[frame.shadow]
  };
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
  root.dataset.pageTheme = colors.pageBgType;
  root.dataset.workFrame = frame.style;
  root.toggleAttribute('data-work-has-image', Boolean(backgroundImage.url));
  for (const block of layout.blocks) {
    const element = root.querySelector('[data-theme-block="' + block.id + '"]');
    if (!element) continue;
    element.toggleAttribute('data-theme-hide', !block.visible);
    element.dataset.themeHeight = block.height || 'standard';
    element.style.setProperty('--work-span', String(block.colSpan));
  }
  return theme;
}
