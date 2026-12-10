export const INK_WIDTH = 1000;
export const INK_HEIGHT = 640;
const INK_RADIUS = 3.9;

const radius = point => INK_RADIUS * (0.65 + 0.7 * point.pressure);
const midpoint = (left, right) => ({
  x: (left.x + right.x) / 2,
  y: (left.y + right.y) / 2
});

export function paintStroke(context, stroke) {
  if (!stroke.length) return;
  context.fillStyle = '#16243b';
  context.strokeStyle = '#16243b';
  context.lineCap = 'round';
  context.lineJoin = 'round';

  if (stroke.length === 1) {
    const point = stroke[0];
    context.beginPath();
    context.arc(point.x, point.y, radius(point), 0, 2 * Math.PI);
    context.fill();
    return;
  }

  let start = stroke[0];
  for (let index = 0; index < stroke.length - 1; index += 1) {
    const point = stroke[index];
    const next = stroke[index + 1];
    const end = midpoint(point, next);
    context.lineWidth = radius(point) + radius(next);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(point.x, point.y, end.x, end.y);
    context.stroke();
    start = end;
  }

  const last = stroke.at(-1);
  context.lineWidth = radius(last) * 2;
  context.beginPath();
  context.moveTo(start.x, start.y);
  context.lineTo(last.x, last.y);
  context.stroke();
}

export function inkBounds(rgba, width, height) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  let alpha = 3;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, alpha += 4) {
      if (rgba[alpha] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : {left, top, width: right - left + 1, height: bottom - top + 1};
}

export function createInkCanvas(scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = INK_WIDTH * scale;
  canvas.height = INK_HEIGHT * scale;
  return canvas;
}

export function cropInk(strokes, {scale = 1, padding = 18} = {}) {
  const source = createInkCanvas(scale);
  const context = source.getContext('2d', {willReadFrequently: true});
  context.scale(scale, scale);
  strokes.forEach(stroke => paintStroke(context, stroke));
  const data = context.getImageData(0, 0, source.width, source.height).data;
  const bounds = inkBounds(data, source.width, source.height);
  if (!bounds) return null;

  const margin = padding * scale;
  const canvas = document.createElement('canvas');
  canvas.width = bounds.width + margin * 2;
  canvas.height = bounds.height + margin * 2;
  const output = canvas.getContext('2d');
  output.fillStyle = '#ffffff';
  output.fillRect(0, 0, canvas.width, canvas.height);
  output.drawImage(source, bounds.left, bounds.top, bounds.width, bounds.height,
    margin, margin, bounds.width, bounds.height);
  return canvas;
}

export function exampleInk() {
  return [
    [[26.9, 6.8], [33.2, 1.9], [34.6, 1.9], [33.9, 12.4], [33.9, 30.6]],
    [[12, 39], [37, 38], [60, 39]],
    [[25.44, 55.84], [27.66, 51.4], [32.1, 49.18], [37.28, 49.18], [42.46, 52.88],
      [43.2, 58.06], [40.98, 63.24], [35.06, 69.9], [27.66, 78.04], [44.68, 77.3]]
  ].map(stroke => stroke.map(([x, y]) => ({x: 392 + x * 3, y: 200 + y * 3, pressure: 0.5})));
}
