// Place names near true coordinates in 3 stages. Only labels move; dots and company lines never do.
const advanceFor = fontSize => {
  const scale = fontSize / 11;
  return c => (/[\u2e80-\uffff]/u.test(c) ? 11.5 : /[MW@%]/.test(c) ? 9.2 : /[ilI.,'(): ]/.test(c) ? 3.5 : 6.4) * scale;
};

function wrap(text, maxWidth, measure) {
  const lines = [];
  let line = '';
  for (const word of String(text).trim().split(/\s+/)) {
    if (line && measure(line + ' ' + word) > maxWidth) {
      lines.push(line.trim());
      line = '';
    }
    for (const c of word) {
      if (line && measure(line + c) > maxWidth) {
        lines.push(line.trim());
        line = '';
      }
      line += c;
    }
    line += ' ';
  }
  if (line.trim()) lines.push(line.trim());
  return lines.length ? lines : [''];
}

const overlaps = (a, b, gap = 4) =>
  a.left < b.left + b.width + gap &&
  a.left + a.width + gap > b.left &&
  a.top < b.top + b.height + gap &&
  a.top + a.height + gap > b.top;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const textXFor = (left, width, align) =>
  align === 'end' ? left + width : align === 'middle' ? left + width / 2 : left;

export function layoutPointLabels(points, bounds, options = {}) {
  const {
    maxLabels,
    maxWidth = 185,
    requireAll = maxLabels === undefined,
    leaderThreshold = 14,
    marginRight = 0,
    lineHeight = 14,
    fontSize = 11,
    measureText,
    obstacles = points
  } = options;

  const measure = measureText || (text => [...text].reduce((n, c) => n + advanceFor(fontSize)(c), 0));
  const mainRight = Math.max(bounds.left + 40, bounds.right - marginRight);
  const obstacleBoxes = obstacles.map(dot => {
    const r = (dot.radius || 5) + 2;
    return { left: dot.px - r, top: dot.py - r, width: r * 2, height: r * 2 };
  });

  const fitsMain = box =>
    box.left >= bounds.left &&
    box.left + box.width <= mainRight &&
    box.top >= bounds.top &&
    box.top + box.height <= bounds.bottom;

  const hasCollision = (box, placed) =>
    placed.some(other => overlaps(box, other, 4)) ||
    obstacleBoxes.some(dot => overlaps(box, dot, 1));

  // Place sparse/leading points first so clean regions stay uncluttered.
  const density = points.map(p =>
    points.reduce((n, q) => n + (Math.hypot(p.px - q.px, p.py - q.py) < 48 ? 1 : 0), 0)
  );
  const ordered = points
    .map((p, idx) => ({ p, idx, dense: density[idx] }))
    .sort((a, b) =>
      (a.dense - b.dense) ||
      ((a.p.position ?? Infinity) - (b.p.position ?? Infinity)) ||
      (a.p.py - b.p.py) ||
      (a.p.px - b.p.px) ||
      (a.idx - b.idx)
    )
    .map(item => item.p);

  const placed = [];
  const labels = new Map();
  const remaining = [];

  for (const p of ordered) {
    if (maxLabels !== undefined && placed.length >= maxLabels) break;
    const key = p.labelKey || p.modelId;
    const lines = wrap(p.sourceModelName || p.modelId || '未命名模型', maxWidth, measure);
    const width = Math.max(...lines.map(measure), 1);
    const height = lines.length * lineHeight;
    const r = p.radius || 5;
    const gap = r + 5;
    const diag = gap * 0.85;

    // Stage 1: 8 close-in positions around the dot (no redundant leader if within threshold).
    const stage1Slots = [
      { left: p.px + gap, top: p.py - height / 2, align: 'start' },
      { left: p.px - gap - width, top: p.py - height / 2, align: 'end' },
      { left: p.px - width / 2, top: p.py - gap - height, align: 'middle' },
      { left: p.px - width / 2, top: p.py + gap, align: 'middle' },
      { left: p.px + diag, top: p.py - diag - height, align: 'start' },
      { left: p.px - diag - width, top: p.py - diag - height, align: 'end' },
      { left: p.px + diag, top: p.py + diag, align: 'start' },
      { left: p.px - diag - width, top: p.py + diag, align: 'end' }
    ];

    let chosen = null;
    for (let i = 0; i < stage1Slots.length; i++) {
      const slot = stage1Slots[i];
      const left = clamp(slot.left, bounds.left, mainRight - width);
      const top = clamp(slot.top, bounds.top, bounds.bottom - height);
      const box = { left, top, width, height, lines, align: slot.align, textX: textXFor(left, width, slot.align) };
      if (!fitsMain(box) || hasCollision(box, placed)) continue;
      const guideX = clamp(p.px, left, left + width);
      const guideY = clamp(p.py, top, top + height);
      const distance = Math.hypot(guideX - p.px, guideY - p.py);
      const score = distance + i * 0.5;
      if (!chosen || score < chosen.score) {
        chosen = { ...box, guideX, guideY, needsLeader: distance > leaderThreshold, isCallout: false, score };
      }
    }

    // Stage 2: Radial expansion search with thin leader line for crowded clusters.
    if (!chosen) {
      const radii = [24, 48, 78, 115, 155, 200];
      const angles = [0, Math.PI, -Math.PI / 4, -3 * Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 2, Math.PI / 2, -Math.PI / 6, -5 * Math.PI / 6, Math.PI / 6, 5 * Math.PI / 6];
      for (const rad of radii) {
        for (const angle of angles) {
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const ax = p.px + cos * rad;
          const ay = p.py + sin * rad;
          const align = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
          const rawLeft = align === 'start' ? ax : align === 'end' ? ax - width : ax - width / 2;
          const left = clamp(rawLeft, bounds.left, mainRight - width);
          const top = clamp(ay - height / 2, bounds.top, bounds.bottom - height);
          const box = { left, top, width, height, lines, align, textX: textXFor(left, width, align) };
          if (!fitsMain(box) || hasCollision(box, placed)) continue;
          const guideX = clamp(p.px, left, left + width);
          const guideY = clamp(p.py, top, top + height);
          const distance = Math.hypot(guideX - p.px, guideY - p.py);
          const score = distance + Math.abs(ay - p.py) * 0.12;
          if (!chosen || score < chosen.score) {
            chosen = { ...box, guideX, guideY, needsLeader: true, isCallout: false, score };
          }
        }
        if (chosen) break;
      }
    }

    if (chosen) {
      delete chosen.score;
      placed.push(chosen);
      labels.set(key, chosen);
    } else if (requireAll) {
      remaining.push({ p, key });
    }
  }

  // Stage 3: Right-side anti-collision callout column (100% coverage fallback, never drops a point).
  if (remaining.length) {
    remaining.sort((a, b) => a.p.py - b.p.py || a.p.px - b.p.px);
    const calloutLeft = marginRight > 0
      ? mainRight + 14
      : Math.max(bounds.left, bounds.right - Math.min(maxWidth, Math.max(110, (bounds.right - bounds.left) * 0.32)));
    const calloutMaxWidth = Math.max(60, bounds.right - calloutLeft - 4);
    const items = remaining.map(({ p, key }) => {
      const lines = wrap(p.sourceModelName || p.modelId || '未命名模型', calloutMaxWidth, measure);
      const width = Math.max(...lines.map(measure), 1);
      const height = lines.length * lineHeight;
      return { p, key, lines, width, height, top: p.py - height / 2 };
    });

    for (let i = 0; i < items.length; i++) {
      const prevBottom = i ? items[i - 1].top + items[i - 1].height + 4 : bounds.top;
      items[i].top = Math.max(items[i].top, prevBottom);
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const nextTop = i === items.length - 1 ? bounds.bottom : items[i + 1].top - 4;
      items[i].top = Math.min(items[i].top, nextTop - items[i].height);
    }
    for (let i = 0; i < items.length; i++) {
      const minTop = i ? items[i - 1].top + items[i - 1].height + 4 : bounds.top;
      items[i].top = Math.max(minTop, items[i].top);
    }

    for (const item of items) {
      const box = {
        left: calloutLeft,
        top: item.top,
        width: item.width,
        height: item.height,
        lines: item.lines,
        align: 'start',
        textX: calloutLeft,
        guideX: calloutLeft - 4,
        guideY: item.top + item.height / 2,
        needsLeader: true,
        isCallout: true
      };
      placed.push(box);
      labels.set(item.key, box);
    }
  }

  return labels;
}
