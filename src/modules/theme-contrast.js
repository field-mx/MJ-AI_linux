const black = [0, 0, 0];
const white = [255, 255, 255];
const opacity = 0.94;

function rgb(hex) {
  if (typeof hex !== 'string' || hex.length !== 7 || !/^#[a-f0-9]{6}$/i.test(hex)) throw new TypeError('需要六位 Hex 颜色');
  return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function hex(channels) {
  return '#' + channels.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('');
}

function blend(foreground, background, alpha) {
  return foreground.map((channel, index) => alpha * channel + (1 - alpha) * background[index]);
}

function luminance(channels) {
  return channels.map(channel => channel / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
}

function ratio(a, b) {
  const [bright, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (bright + 0.05) / (dark + 0.05);
}

export const contrastRatio = (a, b) => ratio(rgb(a), rgb(b));

function readableInk(surfaces) {
  const minimum = candidate => Math.min(...surfaces.map(surface => ratio(candidate, surface)));
  return minimum(black) >= minimum(white) ? black : white;
}

export function deriveDockTheme(pageBg, primary, muted) {
  const primaryColor = rgb(primary);
  let base = blend(rgb(pageBg), primaryColor, 0.9).map(Math.round);
  const minimum = 4.55;
  const controlFor = candidate => blend(base, candidate, 0.94).map(Math.round);
  // Bound integer compositing against any underlying pixel with room for alpha rounding.
  const surfaces = candidate => [
    base, controlFor(candidate),
    blend(base, black, opacity - 0.01).map(Math.floor),
    blend(base, white, opacity - 0.01).map(Math.ceil)
  ];
  const score = candidate => Math.min(...surfaces(candidate).map(surface => ratio(candidate, surface)));
  let ink = score(black) >= score(white) ? black : white;
  if (score(ink) < minimum) {
    base = blend(base, ink === white ? black : white, 0.85).map(Math.round);
    ink = score(black) >= score(white) ? black : white;
  }
  const mutedColor = muted ? rgb(muted) : ink;
  const control = controlFor(ink);
  const readableMuted = surfaces(ink).every(surface => ratio(mutedColor, surface) >= minimum) ? mutedColor : ink;
  return {
    '--dock-bg': 'rgb(' + base.join(' ') + ' / ' + opacity + ')',
    '--dock-ink': hex(ink),
    '--dock-muted': hex(readableMuted),
    '--dock-border': hex(blend(base, ink, 0.74)),
    '--dock-accent': hex(primaryColor),
    '--dock-accent-ink': hex(readableInk([primaryColor])),
    '--dock-control-bg': hex(control)
  };
}
