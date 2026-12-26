import {savedPageTheme} from './work-page-theme.js';
import {contrastRatio} from './theme-contrast.js';
import {defaultWorkLayout, placeThemeNode, themeImageSource, workThemeBlocks, workThemeSpans, lockedWorkThemeBlocks} from './work-theme-runtime.js';
import {request} from './api-client.js';

const frameChoices = {
  minimal: '纯白极简', hairline: '细线圆角', double_vintage: '复古双线', dashed_sketch: '手绘虚线',
  stamp_scallop: '邮票花边', pixel_step: '像素阶梯', neon_glow: '柔光霓虹', academy_corner: '书卷角花'
};
const heights = {compact: '紧凑', standard: '标准', tall: '沉浸大屏'};
const discardMessage = '还有未发布的装修改动。确定退出并放弃改动吗？';
const sameTheme = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createStudioHistory(initial) {
  const past = [], future = [];
  let current = initial;
  return {
    get current() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(next) {
      if (sameTheme(current, next)) return false;
      if (past.length === 64) past.shift();
      past.push(current);
      future.length = 0;
      current = next;
      return true;
    },
    undo() {
      if (!past.length) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      if (!future.length) return;
      past.push(current);
      current = future.pop();
    }
  };
}

function node(doc, tag, className, text) {
  const result = doc.createElement(tag);
  if (className) result.className = className;
  if (text) result.textContent = text;
  return result;
}

function control(doc, text, onClick, {title, className} = {}) {
  const button = node(doc, 'button', className || 'studio-button', text);
  button.type = 'button';
  if (title) {
    button.title = title;
    button.setAttribute('aria-label', title);
  }
  button.addEventListener('click', onClick);
  return button;
}

function group(doc, label) {
  const result = node(doc, 'div', 'studio-group');
  result.setAttribute('role', 'group');
  result.setAttribute('aria-label', label);
  return result;
}

const icons = {
  lock: 'M6.5 10V7a5.5 5.5 0 0 1 11 0v3M5 10h14a1 1 0 0 1 1 1v9H4v-9a1 1 0 0 1 1-1zm7 4v3',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  eyeOff: 'M3 3l18 18M9 6.5a12 12 0 0 1 3-.5c6 0 10 6 10 6a15 15 0 0 1-3 3.1M6 8a15 15 0 0 0-4 4s4 6 10 6c1.3 0 2.5-.3 3.5-.7'
};

function makeIcon(doc, name) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', icons[name]);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.7');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function addField(doc, parent, labelText, input, output) {
  input.setAttribute('aria-label', labelText);
  const label = node(doc, 'label', 'studio-field');
  const caption = node(doc, 'span', 'studio-caption', labelText);
  if (output) caption.append(output);
  label.append(caption, input);
  parent.append(label);
  return label;
}

export function mountWorkStudio({host, runtime, endpoint, title, published, publishedImage, canEdit,
  autoOpen, onOpenChange, signal, privateWork = false}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const surface = runtime.surface;
  const labels = workThemeBlocks;
  const blockNodes = runtime.blocks;
  let saved = savedPageTheme(published);
  let baselineImage = publishedImage || null;
  let permitted = canEdit;
  let editing = null;
  const launch = node(doc, 'button', 'studio-launch', '装修此页');
  launch.type = 'button';
  let launchBar;
  const risk = () => Boolean(editing && (editing.pending === 'upload' || !sameTheme(editing.history.current, saved)));
  const mayLeave = () => !editing || editing.pending !== 'save' && (!risk() || win.confirm(discardMessage));

  function updateLaunch() {
    if (permitted && !launchBar) {
      launchBar = node(doc, 'div', 'studio-launch-bar');
      launchBar.append(launch);
      host.prepend(launchBar);
    }
    if (!permitted && launchBar) {
      launchBar.remove();
      launchBar = null;
    }
  }

  function end({restoreFocus = false, announce = true} = {}) {
    const active = editing;
    if (!active) return;
    editing = null;
    active.abort.abort();
    active.cleanSelection();
    active.shell.remove();
    delete doc.body.dataset.workStudio;
    delete surface.dataset.wtPreview;
    delete surface.dataset.wtEditing;
    if (launchBar) launchBar.hidden = false;
    runtime.apply(saved, baselineImage);
    if (announce) onOpenChange?.(false);
    if (restoreFocus) launch.focus({preventScroll: true});
  }

  function start() {
    if (!permitted || editing || signal?.aborted) return false;
    const abort = new AbortController();
    const localSignal = abort.signal;
    const shell = node(doc, 'section', 'work-studio');
    shell.setAttribute('aria-label', '作品页装修工作台');
    const toolbar = node(doc, 'header', 'studio-toolbar');
    const titleBlock = node(doc, 'div', 'studio-title');
    titleBlock.append(node(doc, 'strong', '', title), node(doc, 'span', 'studio-mode', '编辑模式'));
    const tools = group(doc, '操作历史与预览');
    const actions = group(doc, '退出与发布');
    const reports = node(doc, 'p', 'studio-status');
    reports.setAttribute('role', 'status');
    toolbar.append(titleBlock, tools, actions, reports);
    const layout = node(doc, 'div', 'studio-layout');
    const layers = node(doc, 'details', 'studio-side studio-layers');
    const inspector = node(doc, 'details', 'studio-side studio-inspector');
    layers.open = inspector.open = !win.matchMedia('(width < 900px)').matches;
    layers.append(node(doc, 'summary', '', '图层与模块'));
    inspector.append(node(doc, 'summary', '', '设计属性'));
    const layerBody = node(doc, 'div', 'studio-side-body');
    const designBody = node(doc, 'div', 'studio-side-body');
    layers.append(layerBody);
    inspector.append(designBody);
    const canvasFrame = node(doc, 'div', 'studio-preview');
    canvasFrame.setAttribute('aria-label', '实时作品预览');
    layout.append(layers, canvasFrame, inspector);
    shell.append(toolbar, layout);
    host.insertBefore(shell, surface);
    doc.body.dataset.workStudio = '1';
    placeThemeNode(canvasFrame, surface);
    const syncToolbarHeight = () => shell.style.setProperty('--studio-toolbar-height', toolbar.offsetHeight + 'px');
    syncToolbarHeight();
    const toolbarSize = new win.ResizeObserver(syncToolbarHeight);
    toolbarSize.observe(toolbar);
    localSignal.addEventListener('abort', () => toolbarSize.disconnect(), {once: true});
    surface.dataset.wtEditing = '';
    launchBar.hidden = true;
    const previewUrls = new Map();
    if (baselineImage && saved?.backgroundImage.url) previewUrls.set(saved.backgroundImage.url, baselineImage);
    const active = {abort, shell, history: createStudioHistory(saved), pending: '', cleanSelection};
    editing = active;
    let selected = null, selectionBlock, dragged, visualDraft;
    const fields = [], rows = new Map(), shortcuts = new Map();
    const pageFields = node(doc, 'div', 'studio-fields');
    const moduleFields = node(doc, 'div', 'studio-fields');
    designBody.append(pageFields, moduleFields);
    const outline = node(doc, 'div', 'studio-selection');
    const outlineLabel = node(doc, 'strong', 'studio-dimensions');
    const status = message => {
      if (reports.textContent === message) return;
      reports.textContent = message;
      syncToolbarHeight();
    };
    const actual = () => active.history.current || defaultWorkLayout();
    const activeBlock = () => actual().layout.blocks.find(block => block.id === selected);

    function cleanSelection() {
      selectionBlock?.removeAttribute('data-wt-selected');
      outline.remove();
      if (surface.parentNode === canvasFrame) placeThemeNode(host, surface, shell);
    }

    function update(change) {
      if (active.pending === 'save') return;
      const next = structuredClone(actual());
      change(next);
      if (active.history.record(next)) {
        if (active.pending !== 'upload') status('');
        paint();
      }
    }

    function changeBlock(change) {
      if (selected) update(theme => change(theme.layout.blocks.find(block => block.id === selected)));
    }

    function choose(id) {
      selected = id;
      paint(false);
    }

    function reorder(from, to) {
      if (!rows.has(from) || !rows.has(to) || from === to) return;
      update(theme => {
        const list = theme.layout.blocks;
        const index = list.findIndex(block => block.id === to);
        const [entry] = list.splice(list.findIndex(block => block.id === from), 1);
        list.splice(index, 0, entry);
      });
    }

    function shift(id, offset) {
      const list = actual().layout.blocks.filter(block => rows.has(block.id));
      const target = list[list.findIndex(block => block.id === id) + offset];
      if (target) reorder(id, target.id);
    }

    function toggle(id) {
      if (lockedWorkThemeBlocks.has(id)) return;
      update(theme => {
        const block = theme.layout.blocks.find(item => item.id === id);
        block.visible = !block.visible;
      });
    }

    function navigateHistory(forward) {
      if (active.pending) return;
      if (forward) active.history.redo();
      else active.history.undo();
      status('');
      paint();
    }

    function setViewport(phone) {
      surface.dataset.wtPreview = phone ? 'phone' : 'desktop';
      canvasFrame.dataset.viewport = surface.dataset.wtPreview;
      desktop.setAttribute('aria-pressed', String(!phone));
      mobile.setAttribute('aria-pressed', String(phone));
    }

    async function upload(file) {
      if (!file || active.pending) return;
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        status('请选择不超过 5 MB 的 PNG、JPEG 或 WebP 图片。');
        return;
      }
      active.pending = 'upload';
      status('正在上传背景图片…');
      paint(false);
      try {
        const {backgroundImage, previewUrl} = await request(endpoint + '/background', {
          method: 'POST', headers: {'content-type': file.type}, body: file, signal: localSignal
        });
        if (localSignal.aborted) return;
        if (!previewUrl || !backgroundImage?.url || themeImageSource(backgroundImage.url, previewUrl) !== previewUrl) {
          throw new Error('背景图片未能生成安全预览。');
        }
        previewUrls.set(backgroundImage.url, previewUrl);
        update(theme => { theme.backgroundImage.url = backgroundImage.url; });
        status('图片已载入预览。发布后访客可见。');
      } catch (error) {
        if (!localSignal.aborted) status(error.message || '上传失败，请重试。');
      } finally {
        active.pending = '';
        if (!localSignal.aborted) paint(false);
      }
    }

    async function publish() {
      if (active.pending || !risk()) return;
      const next = active.history.current;
      active.pending = 'save';
      status('正在保存…');
      paint(false);
      try {
        const {pageTheme} = await request(endpoint, {
          method: next ? 'PUT' : 'DELETE', body: next ? JSON.stringify(next) : undefined, signal: localSignal
        });
        if (localSignal.aborted) return;
        saved = savedPageTheme(pageTheme);
        baselineImage = privateWork ? previewUrls.get(saved?.backgroundImage.url) || null : null;
        active.history = createStudioHistory(saved);
        previewUrls.clear();
        if (baselineImage) previewUrls.set(saved.backgroundImage.url, baselineImage);
        paint();
        status(privateWork ? '装修已保存。作品通过审核后，访客可见。' : '已发布到作品页。');
      } catch (error) {
        if (!localSignal.aborted) status(error.message || '保存失败，请重试。');
      } finally {
        active.pending = '';
        if (!localSignal.aborted) paint(false);
      }
    }

    const undo = control(doc, '↶ 撤销', () => navigateHistory(false), {title: '撤销装修改动'});
    const redo = control(doc, '↷ 重做', () => navigateHistory(true), {title: '重做装修改动'});
    undo.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
    redo.setAttribute('aria-keyshortcuts', 'Control+Y Meta+Shift+Z');
    const desktop = control(doc, '桌面', () => setViewport(false));
    const mobile = control(doc, '手机', () => setViewport(true));
    tools.append(undo, redo, desktop, mobile);
    const reset = control(doc, '恢复纯白默认', () => {
      if (!active.pending && active.history.record(null)) { status(''); paint(); }
    });
    const exit = control(doc, '退出装修', () => {
      if (mayLeave()) end({restoreFocus: true});
    });
    const save = control(doc, privateWork ? '保存装修' : '保存并发布', () => void publish(), {className: 'studio-button studio-publish'});
    actions.append(reset, exit, save);

    const page = control(doc, '页面设置', () => { choose(null); inspector.open = true; }, {className: 'studio-button studio-page-select'});
    layerBody.append(page);
    const layersList = node(doc, 'ol', 'studio-block-list');
    layerBody.append(layersList);
    for (const id of blockNodes.keys()) {
      const row = node(doc, 'li', 'studio-block-row');
      row.dataset.studioBlock = id;
      const handle = node(doc, 'span', 'studio-drag', '⠿');
      handle.draggable = true;
      handle.title = '拖拽排序';
      handle.setAttribute('aria-hidden', 'true');
      const pick = control(doc, labels[id], () => { choose(id); inspector.open = true; });
      pick.classList.add('studio-pick');
      pick.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
      pick.addEventListener('keydown', event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        shift(id, event.key === 'ArrowUp' ? -1 : 1);
      });
      const previous = control(doc, '↑', () => shift(id, -1), {title: labels[id] + '上移'});
      const following = control(doc, '↓', () => shift(id, 1), {title: labels[id] + '下移'});
      const operations = group(doc, labels[id] + '的操作');
      operations.classList.add('studio-row-tools');
      operations.append(previous, following);
      let visibility;
      if (lockedWorkThemeBlocks.has(id)) {
        const lock = node(doc, 'span', 'studio-lock');
        lock.append(makeIcon(doc, 'lock'));
        lock.title = '必需模块，始终显示';
        lock.setAttribute('role', 'img');
        lock.setAttribute('aria-label', '锁定显示');
        operations.append(lock);
      } else {
        visibility = control(doc, '', () => toggle(id));
        const showIcon = makeIcon(doc, 'eye'), hideIcon = makeIcon(doc, 'eyeOff');
        showIcon.classList.add('studio-icon-show');
        hideIcon.classList.add('studio-icon-hide');
        visibility.append(showIcon, hideIcon);
        operations.append(visibility);
      }
      row.append(handle, pick, operations);
      layersList.append(row);
      rows.set(id, {row, pick, previous, following, visibility});
      handle.addEventListener('dragstart', event => {
        if (active.pending === 'save') { event.preventDefault(); return; }
        dragged = id;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
      });
      handle.addEventListener('dragend', () => { dragged = null; });
      row.addEventListener('dragover', event => {
        if (dragged) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }
      });
      row.addEventListener('drop', event => {
        if (!dragged) return;
        event.preventDefault();
        reorder(dragged, id);
        dragged = null;
      });
    }

    function settings(label) {
      const fieldset = node(doc, 'fieldset', 'studio-fieldset');
      fieldset.append(node(doc, 'legend', '', label));
      pageFields.append(fieldset);
      return fieldset;
    }

    function themeField(parent, label, category, key, type, options) {
      const input = node(doc, type === 'select' ? 'select' : 'input', 'studio-input');
      let valueLabel;
      if (type === 'select') {
        for (const [value, text] of Object.entries(options)) {
          const option = node(doc, 'option', '', text);
          option.value = value;
          input.append(option);
        }
      } else {
        input.type = type;
      }
      if (type === 'range') {
        Object.assign(input, {min: options[0], max: options[1], step: options[2]});
        valueLabel = node(doc, 'span', 'studio-field-value');
      }
      const labelNode = addField(doc, parent, label, input, valueLabel);
      const get = theme => category ? theme[category][key] : theme[key];
      const read = () => type === 'range' ? input.valueAsNumber : input.value;
      const commit = () => {
        const value = read();
        if (get(actual()) === value) return;
        update(theme => { (category ? theme[category] : theme)[key] = value; });
      };
      if (type === 'range' || type === 'color') {
        // Dragging or scrubbing is one edit. The shared runtime paints intermediate values.
        input.addEventListener('input', () => {
          const preview = structuredClone(actual());
          (category ? preview[category] : preview)[key] = read();
          if (valueLabel) valueLabel.textContent = String(read());
          visualDraft = preview;
          runtime.apply(preview, previewImage(preview));
          paintContrast(preview);
        });
        input.addEventListener('blur', () => { if (!localSignal.aborted && visualDraft) paint(); });
      }
      input.addEventListener('change', commit);
      fields.push(theme => {
        input.value = get(theme);
        if (valueLabel) valueLabel.textContent = input.value;
      });
      return labelNode;
    }

    themeField(settings('页面尺寸'), '画布最大宽度', null, 'canvasWidth', 'select',
      {compact: '紧凑', standard: '标准', wide: '宽屏'});
    const backdrop = settings('页面背景');
    themeField(backdrop, '背景类型', 'colors', 'pageBgType', 'select', {solid: '纯色', gradient: '渐变'});
    themeField(backdrop, '背景颜色', 'colors', 'pageBg', 'color');
    const gradientColor = themeField(backdrop, '渐变终点色', 'colors', 'pageGradientTo', 'color');
    const gradientAngle = themeField(backdrop, '渐变角度', 'colors', 'pageGradientAngle', 'range', [0, 360, 1]);

    const image = settings('背景图片');
    const file = node(doc, 'input', 'studio-file');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp';
    const drop = addField(doc, image, '拖入图片或选择文件', file);
    drop.classList.add('studio-drop');
    file.addEventListener('change', () => { void upload(file.files[0]); file.value = ''; });
    drop.addEventListener('dragover', event => {
      event.preventDefault();
      drop.dataset.dragging = '';
    });
    drop.addEventListener('dragleave', () => { delete drop.dataset.dragging; });
    drop.addEventListener('drop', event => {
      event.preventDefault();
      delete drop.dataset.dragging;
      void upload(event.dataTransfer.files[0]);
    });
    const removeImage = control(doc, '清除背景图片', () => update(theme => { theme.backgroundImage.url = null; }));
    image.append(removeImage);
    const imageBlur = themeField(image, '图片模糊度', 'backgroundImage', 'blur', 'range', [0, 24, 1]);
    const imageOverlay = themeField(image, '遮罩浓度', 'backgroundImage', 'overlayOpacity', 'range', [0, 0.75, 0.01]);

    const colors = settings('卡片与文字');
    themeField(colors, '卡片底色', 'colors', 'surfaceBg', 'color');
    themeField(colors, '卡片不透明度', 'colors', 'surfaceOpacity', 'range', [0.55, 1, 0.01]);
    themeField(colors, '毛玻璃模糊度', 'colors', 'surfaceBlur', 'range', [0, 20, 1]);
    themeField(colors, '主题强调色', 'colors', 'primary', 'color');
    themeField(colors, '文字颜色', 'colors', 'text', 'color');
    themeField(colors, '辅助文字颜色', 'colors', 'muted', 'color');
    const contrast = node(doc, 'p', 'studio-contrast');
    colors.append(contrast);
    themeField(colors, '字体风格', 'typography', 'fontFamily', 'select', {sans: '无衬线', serif: '学术衬线', mono: '等宽'});

    const frame = settings('边框与间距');
    const frames = group(doc, '边框与花边');
    frames.classList.add('studio-frames');
    const frameButtons = new Map();
    for (const [id, label] of Object.entries(frameChoices)) {
      const option = control(doc, label, () => update(theme => { theme.frame.style = id; }));
      option.dataset.frameStyle = id;
      option.prepend(node(doc, 'span', 'wt-swatch'));
      frames.append(option);
      frameButtons.set(id, option);
    }
    frame.append(frames);
    themeField(frame, '卡片圆角', 'frame', 'radius', 'range', [0, 28, 1]);
    themeField(frame, '模块间距', 'frame', 'gap', 'range', [8, 32, 1]);
    themeField(frame, '卡片阴影', 'frame', 'shadow', 'select', {none: '无', soft: '轻柔', medium: '中等', strong: '明显'});

    function spans(collection, label) {
      const spanGroup = group(doc, label);
      spanGroup.classList.add('studio-spans');
      for (const span of workThemeSpans) {
        const btn = control(doc, String(span), () => changeBlock(block => { block.colSpan = span; }));
        btn.title = span + ' / 12 列';
        spanGroup.append(btn);
        collection.set(span, btn);
      }
      return spanGroup;
    }

    const moduleTitle = node(doc, 'h2', 'studio-module-title');
    const moduleWidth = node(doc, 'fieldset', 'studio-fieldset');
    const moduleSpans = new Map();
    moduleWidth.append(node(doc, 'legend', '', '模块宽度（12 列）'), spans(moduleSpans, '模块宽度'));
    const heightInput = node(doc, 'select', 'studio-input');
    for (const [value, label] of Object.entries(heights)) {
      const option = node(doc, 'option', '', label);
      option.value = value;
      heightInput.append(option);
    }
    const heightField = addField(doc, moduleWidth, '试用区高度', heightInput);
    heightInput.addEventListener('change', () => changeBlock(block => { block.height = heightInput.value; }));
    const moduleActions = group(doc, '模块顺序与显隐');
    const up = control(doc, '上移', () => shift(selected, -1));
    const down = control(doc, '下移', () => shift(selected, 1));
    const visible = control(doc, '', () => toggle(selected));
    const locked = node(doc, 'p', 'studio-rule', '必需模块，始终显示。');
    moduleActions.append(up, down, visible);
    const rules = node(doc, 'p', 'studio-rule', '剩余列数不足时自动换行。小屏自动单列。');
    moduleFields.append(moduleTitle, moduleWidth, rules, moduleActions, locked);
    outline.append(outlineLabel, spans(shortcuts, '快捷列宽'));

    function previewImage(theme) {
      return previewUrls.get(theme?.backgroundImage.url) || null;
    }

    function paintContrast(theme) {
      const palette = theme.colors;
      const backgrounds = [palette.surfaceBg, palette.pageBg];
      if (palette.pageBgType === 'gradient') backgrounds.push(palette.pageGradientTo);
      const ratio = Math.min(...backgrounds.map(base => contrastRatio(base, palette.text)));
      contrast.dataset.pass = String(ratio >= 4.5);
      const result = ratio >= 4.5 ? '达标' : '低于 4.5:1';
      contrast.textContent = '文字对比度 ' + ratio.toFixed(2) + ':1 · ' + result +
        (theme.backgroundImage.url ? '（以所选底色计算）' : '');
    }

    function paint(repaint = true) {
      const draft = active.history.current, theme = actual();
      if (repaint) { visualDraft = null; runtime.apply(draft, previewImage(draft)); }
      undo.disabled = Boolean(active.pending) || !active.history.canUndo;
      redo.disabled = Boolean(active.pending) || !active.history.canRedo;
      save.disabled = Boolean(active.pending) || !risk();
      reset.disabled = Boolean(active.pending) || draft === null;
      exit.disabled = active.pending === 'save';
      file.disabled = Boolean(active.pending);
      layers.inert = inspector.inert = active.pending === 'save';
      gradientColor.hidden = gradientAngle.hidden = theme.colors.pageBgType !== 'gradient';
      const hasImage = Boolean(theme.backgroundImage.url);
      removeImage.hidden = imageBlur.hidden = imageOverlay.hidden = !hasImage;
      page.setAttribute('aria-pressed', String(selected === null));
      pageFields.hidden = selected !== null;
      moduleFields.hidden = selected === null;
      for (const sync of fields) sync(theme);
      for (const [id, item] of frameButtons) item.setAttribute('aria-pressed', String(id === theme.frame.style));
      paintContrast(theme);

      const ordered = theme.layout.blocks.filter(block => rows.has(block.id));
      let before = null;
      for (const [index, block] of Array.from(ordered.entries()).reverse()) {
        const {row, pick, previous, following, visibility} = rows.get(block.id);
        placeThemeNode(layersList, row, before);
        before = row;
        pick.setAttribute('aria-pressed', String(block.id === selected));
        previous.disabled = index === 0;
        following.disabled = index === ordered.length - 1;
        if (visibility) {
          const label = (block.visible ? '隐藏' : '显示') + labels[block.id];
          visibility.title = label;
          visibility.dataset.layerVisible = String(block.visible);
          visibility.setAttribute('aria-label', label);
          row.toggleAttribute('data-layer-hidden', !block.visible);
        }
      }

      const block = activeBlock();
      const target = block?.visible ? blockNodes.get(block.id) : null;
      if (selectionBlock !== target) {
        selectionBlock?.removeAttribute('data-wt-selected');
        if (target) {
          target.dataset.wtSelected = '';
          target.prepend(outline);
        } else outline.remove();
        selectionBlock = target;
      }
      if (!block) return;
      moduleTitle.textContent = labels[block.id];
      heightField.hidden = block.id !== 'app_stage';
      heightInput.value = block.height || 'standard';
      const index = ordered.findIndex(item => item.id === block.id);
      up.disabled = index === 0;
      down.disabled = index === ordered.length - 1;
      locked.hidden = !(visible.hidden = lockedWorkThemeBlocks.has(block.id));
      visible.textContent = block.visible ? '隐藏模块' : '显示模块';
      outlineLabel.textContent = labels[block.id] + ' · ' + block.colSpan + '/12 列';
      for (const collection of [shortcuts, moduleSpans]) {
        for (const [span, item] of collection) {
          item.setAttribute('aria-pressed', String(span === block.colSpan));
          item.disabled = active.pending === 'save';
        }
      }
    }

    surface.addEventListener('click', event => {
      if (event.target.closest('a,button,input,select,textarea,canvas,summary,label,video,[contenteditable]')) return;
      const section = event.target.closest('[data-theme-block]');
      choose(section ? section.dataset.themeBlock : null);
    }, {signal: localSignal});
    doc.addEventListener('keydown', event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented
          || event.target.closest?.('input,select,textarea,canvas,[contenteditable],dialog')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      navigateHistory(key === 'y' || event.shiftKey);
    }, {signal: localSignal, capture: true});
    win.addEventListener('beforeunload', event => {
      if (!risk() && active.pending !== 'save') return;
      event.preventDefault();
      event.returnValue = '';
    }, {signal: localSignal});
    setViewport(false);
    paint();
    titleBlock.querySelector('strong').tabIndex = -1;
    titleBlock.querySelector('strong').focus({preventScroll: true});
    onOpenChange?.(true);
    return true;
  }

  launch.addEventListener('click', start, {signal});
  signal?.addEventListener('abort', () => end({announce: false}), {once: true});
  updateLaunch();
  if (autoOpen && !start()) onOpenChange?.(false);
  return {
    mayLeave,
    sync(next, allowed) {
      permitted = allowed;
      if (!editing || !allowed) {
        saved = savedPageTheme(next);
        end();
        runtime.apply(saved, baselineImage);
      }
      updateLaunch();
    }
  };
}
