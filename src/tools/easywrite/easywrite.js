import modelAssets from './model-assets.js';
import {INK_HEIGHT, INK_WIDTH, createInkCanvas, cropInk, exampleInk, paintStroke} from './ink.js';

const elements = Object.fromEntries([
  'drawing', 'undo', 'redo', 'clear', 'try-example', 'download-image', 'copy-image',
  'image-status', 'automatic', 'recognize', 'recognition-status', 'latex', 'copy-latex', 'latex-status'
].map(id => [id, document.getElementById(id)]));

const canvas = elements.drawing;
const context = canvas.getContext('2d');
const committedInk = createInkCanvas();
const committedContext = committedInk.getContext('2d');
const canCopyImage = Boolean(navigator.clipboard?.write && window.ClipboardItem);
const idleMessage = '写完后点击「识别公式」，或开启自动识别。';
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

function status(message) {
  elements['recognition-status'].textContent = message;
}

function refreshControls() {
  const empty = strokes.length === 0;
  elements.undo.disabled = past.length === 0;
  elements.redo.disabled = future.length === 0;
  elements.clear.disabled = empty;
  elements['try-example'].disabled = !empty;
  elements['download-image'].disabled = empty;
  elements['copy-image'].disabled = empty || !canCopyImage;
  elements.recognize.disabled = empty || unsupported || Boolean(active && active.revision === revision && !dirty);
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
      context.strokeStyle = '#284fb9';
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
    timer = setTimeout(startRecognition, 900);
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
      } else {
        status('未能识别。试着将单行公式写大一些，再点击「识别公式」。');
      }
    }
  }
  refreshControls();
  if (queued && !failed) startRecognition();
}

function startRecognition() {
  resetQueue();
  if (drawing || dirty || !strokes.length) return;
  if (active) {
    queued = active.revision !== revision;
    return;
  }

  const id = ++requestId;
  active = {id, revision, timeout: setTimeout(workerFailed, 180000)};
  refreshControls();
  status('正在准备识别…');
  try {
    initWorker();
    const crop = cropInk(strokes, {padding: 6});
    if (!crop) {
      finishRecognition({type: 'error', id, reason: 'empty'});
      return;
    }
    const image = crop.getContext('2d').getImageData(0, 0, crop.width, crop.height);
    worker.postMessage({type: 'recognize', id, image}, [image.data.buffer]);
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

if (!canCopyImage) elements['copy-image'].title = '当前浏览器可使用「下载 PNG」。';
refreshControls();
