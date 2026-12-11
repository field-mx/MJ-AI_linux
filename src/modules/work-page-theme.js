const blocks = ['author_ip', 'app_stage', 'hero_header', 'demo_gallery', 'intro_body', 'source_actions'];
const defaultSpans = [4, 8, 12, 12, 12, 12];

export function defaultPageTheme() {
  return {
    version: 1,
    canvasWidth: 'standard',
    colors: {
      pageBg: '#ffffff',
      pageBgType: 'solid',
      pageGradientTo: '#f6f8f4',
      pageGradientAngle: 180,
      surfaceBg: '#ffffff',
      surfaceOpacity: 1,
      surfaceBlur: 0,
      primary: '#28543d',
      text: '#1f2e24',
      muted: '#56655a'
    },
    backgroundImage: {url: null, blur: 0, overlayOpacity: 0.15},
    typography: {fontFamily: 'sans'},
    frame: {style: 'minimal', radius: 14, gap: 18, shadow: 'soft'},
    layout: {blocks: blocks.map((id, index) => ({
      id, colSpan: defaultSpans[index], ...(id === 'app_stage' ? {height: 'standard'} : {}), visible: true
    }))}
  };
}

export const communityThemeImage = /^\/api\/public\/community\/media\/([a-zA-Z0-9_-]{1,80})(?![\s\S])/;
export const workThemeImage = /^\/api\/public\/works\/([a-zA-Z0-9_-]{1,100})\/theme-bg\/([a-f0-9]{64})\.(png|jpg|webp)(?![\s\S])/;
export const workThemePreviewPath = /^\/api\/me\/works\/([a-zA-Z0-9_-]{1,100})\/page-theme\/background\/([a-f0-9]{64})\.(png|jpg|webp)(?![\s\S])/;
export const workThemePreview = /^\/api\/me\/works\/([a-zA-Z0-9_-]{1,100})\/page-theme\/background\/([a-f0-9]{64})\.(png|jpg|webp)\?preview=[a-f0-9]{64}(?![\s\S])/;
const color = value => typeof value === 'string' && value.length === 7 && /^#[0-9a-fA-F]{6}$/.test(value);
const choice = (...values) => value => values.includes(value);
const range = (min, max) => value => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const bool = value => typeof value === 'boolean';

function invalid(field) {
  throw new TypeError('页面主题字段无效：' + field);
}

function shape(value, fields, path) {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid(path);
  const keys = Reflect.ownKeys(value);
  if (keys.length !== Object.keys(fields).length || keys.some(key => !Object.hasOwn(fields, key))) invalid(path);
  return Object.fromEntries(Object.entries(fields).map(([key, validate]) => {
    const entry = Object.getOwnPropertyDescriptor(value, key);
    const field = path + '.' + key;
    if (!entry || !Object.hasOwn(entry, 'value') || !validate(entry.value)) invalid(field);
    return [key, entry.value];
  }));
}

export function validatePageTheme(input) {
  const present = () => true;
  const theme = shape(input, {
    version: choice(1), canvasWidth: choice('compact', 'standard', 'wide'),
    colors: present, backgroundImage: present, typography: present, frame: present, layout: present
  }, 'pageTheme');
  theme.colors = shape(theme.colors, {
    pageBg: color, pageBgType: choice('solid', 'gradient'), pageGradientTo: color,
    pageGradientAngle: range(0, 360), surfaceBg: color, surfaceOpacity: range(0.55, 1),
    surfaceBlur: range(0, 20), primary: color, text: color, muted: color
  }, 'colors');
  theme.backgroundImage = shape(theme.backgroundImage, {
    url: url => url === null || (typeof url === 'string' && (communityThemeImage.test(url) || workThemeImage.test(url))),
    blur: range(0, 24), overlayOpacity: range(0, 0.75)
  }, 'backgroundImage');
  theme.typography = shape(theme.typography, {fontFamily: choice('sans', 'serif', 'mono')}, 'typography');
  theme.frame = shape(theme.frame, {
    style: choice('minimal', 'hairline', 'double_vintage', 'dashed_sketch', 'stamp_scallop', 'pixel_step', 'neon_glow', 'academy_corner'),
    radius: range(0, 28), gap: range(8, 32), shadow: choice('none', 'soft', 'medium', 'strong')
  }, 'frame');
  const layout = shape(theme.layout, {blocks: value => Array.isArray(value) && value.length === blocks.length}, 'layout');
  const seen = new Set();
  theme.layout = {blocks: Array.from(layout.blocks, row => {
    const fields = {id: choice(...blocks), colSpan: choice(3, 4, 6, 8, 12), visible: bool};
    if (row && Object.hasOwn(row, 'height')) fields.height = choice('compact', 'standard', 'tall');
    const block = shape(row, fields, 'layout.blocks');
    if (seen.has(block.id) || (['author_ip', 'app_stage'].includes(block.id) && !block.visible)) invalid('layout.blocks');
    seen.add(block.id);
    return block;
  })};
  return theme;
}

export function savedPageTheme(value) {
  if (value == null) return null;
  try { return validatePageTheme(value); } catch { return null; }
}
