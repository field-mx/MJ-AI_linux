import modelAssets from './model-assets.js';
import {INK_HEIGHT, INK_WIDTH, createInkCanvas, cropInk, exampleInk, paintStroke} from './ink.js';
import {mountTrial} from './trial.js?v=0.33.0';
import {mountWorkComments} from './dock/work-comments.js?v=0.40.0';
import {mountGlobalDock} from './dock/global-dock.js?v=0.40.0';
import {mountWorkThemeRuntime} from './dock/work-theme-runtime.js';
import {mountWorkStudio} from './dock/work-studio-editor.js';

const dock = mountGlobalDock(document.body);
dock.setCollapsible(true);
const worksTab = dock.nav.querySelector('[data-view="works"]');
worksTab.classList.add('is-active');
worksTab.setAttribute('aria-current', 'page');
const studioHost = document.querySelector('.work-studio-host');
const themeRuntime = mountWorkThemeRuntime(studioHost.querySelector('.work-theme-surface'), {
  setDockTheme: theme => dock.setTheme(theme)
});
let studio;
function setCustomizeQuery(enabled) {
  const url = new URL(location.href);
  if (enabled) url.searchParams.set('customize', '1');
  else url.searchParams.delete('customize');
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

const elements = Object.fromEntries([
  'drawing', 'undo', 'redo', 'clear', 'try-example', 'download-image', 'copy-image',
  'image-status', 'automatic', 'recognize', 'recognition-status', 'latex', 'copy-latex', 'latex-status'
].map(id => [id, document.getElementById(id)]));

const canvas = elements.drawing;
const context = canvas.getContext('2d');
const committedInk = createInkCanvas();
const committedContext = committedInk.getContext('2d');
const canCopyImage = Boolean(navigator.clipboard?.write && window.ClipboardItem);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const idleMessage = '写完后点击「识别公式」。';
const unsupportedMessage = '当前浏览器无法运行识别模型。可继续书写，导出 PNG 或手动编辑 LaTeX。';
const past = [];
const future = [];
let strokes = [];
let drawing = null;
let cursor = null;
let frame = 0;

let revision = 0;
let requestId = 0;
let worker;
let active;
let queued = false;
let timer;
let dirty = false;
let failed = false;
let unsupported = false;
let modelReady = false;
let pendingAuthorization;

function canUseOffline() {
  return navigator.onLine === false && trial.state?.offlineAllowed && trial.state.limit === null && modelReady;
}

function retryMatches(state, inkRevision) {
  return pendingAuthorization?.revision === inkRevision && pendingAuthorization.viewerId === state?.viewerId;
}

function trialBlockReason(state, automatic = false, inkRevision = revision) {
  if (!state) return '请联网核对试用权限。画板和 PNG 导出可继续使用。';
  if (state.limit === 0) return '在线公式识别已关闭。画板和 PNG 导出可继续使用。';
  if (state.limit === null) return '';
  if (automatic) return '限次试用需手动点击「识别公式」。';
  if (!state.viewerId) return '请登录账号后试用公式识别。';
  if (state.remaining === 0 && !retryMatches(state, inkRevision)) return '当前账号的识别次数已用完。';
  return '';
}

let recognitionFeedback;
function status(message) {
  const output = elements['recognition-status'];
  if (output.textContent === message) return;
  recognitionFeedback?.cancel();
  output.textContent = message;
  if (!reducedMotion.matches) recognitionFeedback = output.animate?.([{opacity: .65}, {opacity: 1}], 160);
}

function refreshControls() {
  const empty = strokes.length === 0;
  elements.undo.disabled = past.length === 0;
  elements.redo.disabled = future.length === 0;
  elements.clear.disabled = empty;
  elements['try-example'].disabled = !empty;
  elements['download-image'].disabled = empty;
  elements['copy-image'].disabled = empty || !canCopyImage;
  const blocked = trial.state && trialBlockReason(trial.state);
  elements.recognize.disabled = empty || unsupported || Boolean(blocked || active && active.revision === revision && !dirty);
  elements['copy-latex'].disabled = !elements.latex.value.trim();
}

function requestPaint() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(committedInk, 0, 0);
    if (drawing) paintStroke(context, drawing.points);
    if (cursor) {
      context.beginPath();
      context.lineWidth = 2.6;
      context.strokeStyle = '#367756';
      context.arc(cursor.x, cursor.y, 10, 0, 2 * Math.PI);
      context.stroke();
    }
  });
}

function repaintCommittedInk() {
  committedContext.clearRect(0, 0, INK_WIDTH, INK_HEIGHT);
  strokes.forEach(stroke => paintStroke(committedContext, stroke));
  requestPaint();
}

function resetQueue() {
  clearTimeout(timer);
  queued = false;
}

function scheduleRecognition() {
  resetQueue();
  if (elements.automatic.checked && !dirty && !failed && strokes.length) {
    timer = setTimeout(() => startRecognition(true), 900);
  }
}

function drawingChanged() {
  revision += 1;
  resetQueue();
  repaintCommittedInk();
  elements['image-status'].textContent = '';
  elements['latex-status'].textContent = '';
  if (!strokes.length && !dirty) elements.latex.value = '';
  refreshControls();

  if (unsupported) status(unsupportedMessage);
  else if (dirty) status('已编辑 LaTeX。点击「识别公式」可重新生成。');
  else if (!strokes.length) status(idleMessage);
  else if (failed) status('点击「识别公式」可重试。');
  else if (elements.automatic.checked) status('等待识别当前笔迹…');
  else status('点击「识别公式」处理当前笔迹。');
  scheduleRecognition();
}

function replaceStrokes(next) {
  past.push(strokes);
  if (past.length > 80) past.shift();
  strokes = next;
  future.length = 0;
  drawingChanged();
}

function finishStroke() {
  if (!drawing) return;
  const points = drawing.points;
  drawing = null;
  replaceStrokes([...strokes, points]);
}

function undo() {
  finishStroke();
  if (!past.length) return;
  future.push(strokes);
  strokes = past.pop();
  drawingChanged();
}

function redo() {
  if (drawing || !future.length) return;
  past.push(strokes);
  strokes = future.pop();
  drawingChanged();
}

function pointFromEvent(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: Math.min(INK_WIDTH, Math.max(0, (event.clientX - bounds.left) * INK_WIDTH / bounds.width)),
    y: Math.min(INK_HEIGHT, Math.max(0, (event.clientY - bounds.top) * INK_HEIGHT / bounds.height)),
    pressure: event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : 0.5
  };
}

function addPoint(point) {
  const previous = drawing.points.at(-1);
  if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.8 &&
      Math.abs(previous.pressure - point.pressure) < 0.05) return;
  drawing.points.push(point);
  requestPaint();
}

canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || (drawing && drawing.pointer !== undefined)) return;
  event.preventDefault();
  finishStroke();
  resetQueue();
  cursor = null;
  canvas.focus({preventScroll: true});
  drawing = {pointer: event.pointerId, points: [pointFromEvent(event)]};
  canvas.setPointerCapture(event.pointerId);
  requestPaint();
});

canvas.addEventListener('pointermove', event => {
  if (drawing?.pointer !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.() || [];
  for (const point of samples.length ? samples : [event]) addPoint(pointFromEvent(point));
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (drawing?.pointer !== event.pointerId) return;
    if (type === 'pointerup') {
      const point = pointFromEvent(event);
      point.pressure = drawing.points.at(-1).pressure;
      addPoint(point);
    }
    finishStroke();
  });
}

const directions = new Map([
  ['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]]
]);
canvas.addEventListener('keydown', event => {
  const move = directions.get(event.key);
  if (event.altKey || event.ctrlKey || event.metaKey || (drawing && drawing.pointer !== undefined)) return;
  if (!move && ![' ', 'Enter', 'Escape'].includes(event.key)) return;
  event.preventDefault();

  if (!cursor) cursor = {x: INK_WIDTH / 2, y: INK_HEIGHT / 2, pressure: 0.5};
  if (move) {
    const step = event.shiftKey ? 4 : 16;
    cursor = {
      x: Math.min(INK_WIDTH - 4, Math.max(4, cursor.x + move[0] * step)),
      y: Math.min(INK_HEIGHT - 4, Math.max(4, cursor.y + move[1] * step)),
      pressure: 0.5
    };
    if (drawing) addPoint(cursor);
  } else if (event.key === 'Escape' || drawing) {
    if (!event.repeat) finishStroke();
  } else if (!event.repeat) {
    resetQueue();
    drawing = {points: [cursor]};
  }
  requestPaint();
});

canvas.addEventListener('blur', () => {
  if (drawing?.pointer === undefined) finishStroke();
  cursor = null;
  requestPaint();
});

document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.closest?.('textarea, input, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) redo();
  else undo();
});

function workerFailed() {
  worker?.terminate();
  worker = undefined;
  modelReady = false;
  if (active) finishRecognition({type: 'error', id: active.id, reason: 'unavailable'});
}

function initWorker() {
  if (worker) return;
  worker = new Worker(new URL('./recognition-worker.js', import.meta.url), {type: 'module'});
  worker.addEventListener('message', event => {
    const message = event.data;
    if (!active || message?.id !== active.id) return;
    if (message.type === 'progress') {
      if (active.revision !== revision || dirty) return;
      if (message.stage === 'loading') {
        const percent = Number.isFinite(message.percent)
          ? ' ' + Math.max(0, Math.min(100, Math.round(message.percent))) + '%' : '';
        status('正在加载识别模型' + percent + '…');
      } else {
        status('正在识别公式…');
      }
    } else if (message.type === 'ready') {
      modelReady = true;
      void authorizeRecognition(active);
    } else if (message.type === 'result' || message.type === 'error') {
      finishRecognition(message);
    }
  });
  worker.addEventListener('error', event => {
    event.preventDefault();
    workerFailed();
  });
  worker.addEventListener('messageerror', workerFailed);
}

function finishRecognition(message) {
  const completed = active;
  clearTimeout(completed.timeout);
  active = undefined;
  const latex = typeof message.latex === 'string' ? message.latex.trim() : '';
  if (message.type === 'error' && message.reason === 'unavailable') failed = true;
  if (message.type === 'error' && message.reason === 'unsupported') {
    unsupported = true;
    failed = true;
  }

  if (strokes.length && !dirty) {
    if (unsupported) {
      status(unsupportedMessage);
    } else if (failed) {
      status('识别模型暂时无法加载。点击「识别公式」可重试，画板和 PNG 导出可继续使用。');
    } else if (completed.revision === revision) {
      if (message.type === 'result' && latex) {
        elements.latex.value = latex;
        status('识别完成。可检查和编辑 LaTeX。');
      } else if (message.reason === 'trial') {
        status(message.detail);
      } else {
        status('未能识别。试着将单行公式写大一些，再点击「识别公式」。');
      }
    }
  }
  refreshControls();
  if (queued && !failed && elements.automatic.checked) void startRecognition(true);
}

function stopRecognition(attempt, detail) {
  worker?.postMessage({type: 'cancel', id: attempt.id});
  finishRecognition({type: 'error', id: attempt.id, reason: 'trial', detail});
}

async function authorizeRecognition(attempt) {
  if (attempt.revision !== revision || drawing || dirty) {
    stopRecognition(attempt, '点击「识别公式」处理当前笔迹。');
    return;
  }
  let denial = '';
  if (!canUseOffline()) {
    status('正在核对试用权限…');
    const {viewerId, automatic, revision: inkRevision} = attempt;
    if (!retryMatches({viewerId}, inkRevision)) {
      pendingAuthorization = {viewerId, revision: inkRevision, requestId: crypto.randomUUID()};
    }
    const {requestId} = pendingAuthorization;
    try {
      try {
        denial = await trial.authorize({requestId, viewerId, automatic});
      } catch {
        denial = await trial.authorize({requestId, viewerId, automatic});
      }
      pendingAuthorization = undefined;
    } catch {
      if (!canUseOffline()) denial = '暂无法核对试用权限，请联网后点击「识别公式」重试。';
    }
  }
  if (active !== attempt) return;
  if (denial) stopRecognition(attempt, denial);
  else worker.postMessage({type: 'run', id: attempt.id});
}

async function startRecognition(automatic = false) {
  resetQueue();
  if (drawing || dirty || !strokes.length) return;
  if (active) {
    queued = automatic && active.revision !== revision;
    return;
  }

  const id = ++requestId;
  const attempt = {id, revision, automatic, timeout: setTimeout(workerFailed, 180000)};
  active = attempt;
  refreshControls();
  status('正在核对试用权限…');
  const fresh = await trial.refresh();
  if (active !== attempt) return;
  if (attempt.revision !== revision || drawing || dirty) {
    stopRecognition(attempt, '点击「识别公式」处理当前笔迹。');
    return;
  }
  const denial = trialBlockReason(fresh || (canUseOffline() ? trial.state : null), automatic, attempt.revision);
  if (denial) {
    stopRecognition(attempt, denial);
    return;
  }
  attempt.viewerId = (fresh || trial.state).viewerId;
  status('正在准备识别…');
  try {
    initWorker();
    const crop = cropInk(strokes, {padding: 6});
    if (!crop) {
      finishRecognition({type: 'error', id, reason: 'empty'});
      return;
    }
    const image = crop.getContext('2d').getImageData(0, 0, crop.width, crop.height);
    worker.postMessage({type: 'prepare', id, image}, [image.data.buffer]);
  } catch {
    workerFailed();
  }
}

function createPng() {
  const crop = cropInk(strokes, {scale: 2});
  return new Promise((resolve, reject) => {
    if (!crop) {
      reject(new Error('No ink'));
      return;
    }
    crop.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
  });
}

elements.undo.addEventListener('click', undo);
elements.redo.addEventListener('click', redo);
elements.clear.addEventListener('click', () => {
  finishStroke();
  if (strokes.length) replaceStrokes([]);
});
elements['try-example'].addEventListener('click', () => {
  if (!strokes.length) replaceStrokes(exampleInk());
});
elements.automatic.addEventListener('change', () => {
  if (elements.automatic.checked) scheduleRecognition();
  else resetQueue();
  if (strokes.length && !active && !dirty && !failed) {
    status(elements.automatic.checked ? '等待识别当前笔迹…' : '点击「识别公式」处理当前笔迹。');
  }
});
elements.recognize.addEventListener('click', () => {
  finishStroke();
  dirty = false;
  failed = false;
  startRecognition();
});
elements.latex.addEventListener('input', () => {
  dirty = true;
  revision += 1;
  resetQueue();
  elements['latex-status'].textContent = '';
  status('已编辑 LaTeX。点击「识别公式」可重新生成。');
  refreshControls();
});

elements['download-image'].addEventListener('click', async () => {
  try {
    const url = URL.createObjectURL(await createPng());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'easywrite.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    elements['image-status'].textContent = '已生成裁边 PNG。';
  } catch {
    elements['image-status'].textContent = 'PNG 生成失败，请重试。';
  }
});

elements['copy-image'].addEventListener('click', async () => {
  try {
    const item = new ClipboardItem({'image/png': createPng()});
    await navigator.clipboard.write([item]);
    elements['image-status'].textContent = '已复制裁边 PNG。';
  } catch {
    elements['image-status'].textContent = '无法访问剪贴板，可点击「下载 PNG」。';
  }
});

elements['copy-latex'].addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(elements.latex.value);
    elements['latex-status'].textContent = '已复制 LaTeX。';
  } catch {
    elements.latex.focus();
    elements.latex.select();
    elements['latex-status'].textContent = '已选中 LaTeX，请用系统复制命令。';
  }
});

const notices = document.getElementById('model-notices');
for (const [path, title] of [
  ['Pix2Text-MFR-model-card.txt', 'Pix2Text-MFR 模型说明'],
  ['Pix2Text-LICENSE.txt', 'Pix2Text 许可'],
  ['ONNXRuntime-LICENSE.txt', 'ONNX Runtime 许可'],
  ['ONNXRuntime-ThirdPartyNotices.txt', 'ONNX Runtime 第三方声明']
]) {
  const link = document.createElement('a');
  link.href = './assets/' + modelAssets.revision + '/notices/' + path;
  link.textContent = title;
  link.target = '_blank';
  link.rel = 'noopener';
  notices.append(link);
}

const backLink = document.querySelector('.back-link');
if (document.referrer) {
  const previousPage = new URL(document.referrer);
  if (previousPage.origin === location.origin && previousPage.pathname === '/' && previousPage.searchParams.get('view') === 'works') {
    backLink.href = previousPage.href;
  }
}
backLink.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || reducedMotion.matches) return;
  event.preventDefault();
  if (document.body.classList.contains('is-leaving')) return;
  document.body.classList.add('is-leaving');
  setTimeout(() => location.assign(backLink.href), 160);
});
window.addEventListener('pageshow', () => document.body.classList.remove('is-leaving'));

if (!canCopyImage) elements['copy-image'].title = '当前浏览器可使用「下载 PNG」。';
let themeKey;
let releaseComments;
let commentViewer;
const trial = mountTrial(state => {
  if (state) {
    if (!releaseComments || commentViewer !== state.viewerId) {
      releaseComments?.();
      commentViewer = state.viewerId;
      releaseComments = mountWorkComments(document.querySelector('[data-work-comments]'), 'easywrite');
    }
    const allowed = Boolean(state.canConfigure && state.viewerId && state.author?.id === state.viewerId);
    const key = JSON.stringify([state.pageTheme ?? null, allowed, state.viewerId]);
    if (key !== themeKey) {
      themeKey = key;
      if (studio) studio.sync(state.pageTheme, allowed);
      else {
        themeRuntime.apply(state.pageTheme);
        studio = mountWorkStudio({
          host: studioHost, runtime: themeRuntime, endpoint: '/api/easywrite/page-theme',
          title: 'EasyWrite 手写公式', published: state.pageTheme, canEdit: allowed,
          autoOpen: new URL(location.href).searchParams.get('customize') === '1',
          onOpenChange: setCustomizeQuery
        });
        if (new URL(location.href).searchParams.get('customize') !== '1') setCustomizeQuery(false);
      }
    }
  }
  refreshControls();
});
void trial.refresh();
refreshControls();
