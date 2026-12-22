import {defaultPageTheme, savedPageTheme, communityThemeImage, workThemeImage, workThemePreview} from './work-page-theme.js';
import {deriveDockTheme} from './theme-contrast.js';

export const workThemeSpans = [3, 4, 6, 8, 12];
export const workThemeBlocks = {
  author_ip: '作者个人 IP 卡',
  app_stage: '在线试用画布',
  hero_header: '作品标题',
  demo_gallery: '演示画廊',
  intro_body: '详细介绍',
  source_actions: '源码与操作'
};
export const lockedWorkThemeBlocks = new Set(['author_ip', 'app_stage']);

export function defaultWorkLayout() {
  const theme = defaultPageTheme();
  const {blocks} = theme.layout;
  blocks.unshift(...blocks.splice(2, 1));
  return theme;
}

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

export function themeImageSource(publicUrl, previewUrl) {
  const published = workThemeImage.exec(publicUrl);
  const preview = workThemePreview.exec(previewUrl);
  // Only substitute the image path when the author-only URL identifies exactly the same file.
  if (published && preview && published.slice(1).every((part, index) => part === preview[index + 1])) return previewUrl;
  return published || communityThemeImage.test(publicUrl) ? publicUrl : null;
}

export function placeThemeNode(parent, node, before = null) {
  if (node.parentNode === parent && node.nextElementSibling === before) return;
  if (parent.isConnected && node.isConnected && typeof parent.moveBefore === 'function') {
    parent.moveBefore(node, before);
  } else {
    parent.insertBefore(node, before);
  }
}

export function mountWorkThemeRuntime(surface, {setDockTheme, published = null, publishedImage = null} = {}) {
  const grid = surface.querySelector('.work-theme-grid');
  const intro = grid.querySelector?.('[data-work-intro]');
  const blocks = new Map(Array.from([...grid.children, ...(intro?.children || [])], node => [node.dataset.themeBlock, node])
    .filter(([id]) => Object.hasOwn(workThemeBlocks, id)));

  function apply(config, previewUrl) {
    const theme = savedPageTheme(config);
    const {canvasWidth, colors, backgroundImage, typography, frame, layout} = theme || defaultWorkLayout();
    const image = themeImageSource(backgroundImage.url, previewUrl);
    // Empty properties restore the shared palette on reset or discard.
    surface.toggleAttribute('data-wt-custom', Boolean(theme));
    const tokens = {
      '--wt-canvas-width': widths[canvasWidth] + 'px',
      '--wt-page-bg': theme ? colors.pageBg : '',
      '--wt-gradient-to': colors.pageGradientTo,
      '--wt-gradient-angle': colors.pageGradientAngle + 'deg',
      '--wt-surface': theme ? colors.surfaceBg : '',
      '--wt-surface-opacity': colors.surfaceOpacity * 100 + '%',
      '--wt-surface-blur': colors.surfaceBlur + 'px',
      '--wt-primary': theme ? colors.primary : '',
      '--wt-primary-ink': theme ? deriveDockTheme(colors.pageBg, colors.primary)['--dock-accent-ink'] : '',
      '--wt-text': theme ? colors.text : '',
      '--wt-muted': theme ? colors.muted : '',
      '--wt-image-blur': backgroundImage.blur + 'px',
      '--wt-image-overlay': backgroundImage.overlayOpacity * 100 + '%',
      '--wt-image': image ? 'url("' + image + '")' : 'none',
      '--wt-font': fonts[typography.fontFamily],
      '--wt-radius': frame.radius + 'px',
      '--wt-gap': frame.gap + 'px',
      '--wt-shadow': theme ? shadows[frame.shadow] : 'none'
    };
    for (const [name, value] of Object.entries(tokens)) surface.style.setProperty(name, value);
    surface.dataset.pageTheme = colors.pageBgType;
    surface.dataset.frameStyle = frame.style;
    surface.toggleAttribute('data-wt-image', Boolean(image));
    // Reorder the two columns and the introduction layers within their respective containers.
    const next = new Map();
    for (const block of layout.blocks.slice().reverse()) {
      const element = blocks.get(block.id);
      if (!element) continue;
      element.hidden = !block.visible;
      element.dataset.themeHeight = block.height || 'standard';
      element.style.setProperty('--wt-span', String(block.colSpan));
      const parent = intro && element.parentNode === intro ? intro : grid;
      const before = next.get(parent) || null;
      const overview = block.id === 'hero_header' && intro?.querySelector('.work-overview');
      if (overview) placeThemeNode(parent, overview, before);
      placeThemeNode(parent, element, overview || before);
      next.set(parent, element);
    }
    setDockTheme?.(theme);
    return theme;
  }

  apply(published, publishedImage);
  return {apply, blocks, surface};
}
