import assets from './model-assets.js';

const assetUrl = (file) => new URL('./assets/' + assets.revision + '/' + file, import.meta.url).href;
const modelUrl = (file) => assetUrl('model/' + file);
const runtimeUrl = (file) => assetUrl('ort/' + file);
const IMAGE_SIDE = 384;
const START = 2;
const END = 2;
const MAX_TOKENS = 72;
const REQUIRED_WEB_APIS = typeof OffscreenCanvas !== 'undefined'
  && typeof WebAssembly !== 'undefined' && typeof BigInt64Array !== 'undefined';

let loaded;
let jobs = Promise.resolve();
let prepared;

async function loadModel() {
  const {env, InferenceSession, Tensor} = await import(runtimeUrl('ort.wasm.min.mjs'));
  const logicalCores = self.navigator.hardwareConcurrency || 1;
  env.wasm.numThreads = self.crossOriginIsolated ? Math.ceil(Math.min(logicalCores, 8) / 2) : 1;
  env.wasm.proxy = false;
  env.wasm.wasmPaths = {
    mjs: runtimeUrl('ort-wasm-simd-threaded.mjs'),
    wasm: runtimeUrl('ort-wasm-simd-threaded.wasm'),
  };
  const options = { executionProviders: ['wasm'] };
  const response = await fetch(modelUrl('tokenizer.json'));
  if (!response.ok) throw new Error('The local formula vocabulary could not be loaded.');
  const tokenizer = await response.json();
  const tokens = [];
  for (const [token, id] of Object.entries(tokenizer.model.vocab)) tokens[id] = token;
  const special = new Set(tokenizer.added_tokens.filter((token) => token.special).map((token) => token.id));
  const encoder = await InferenceSession.create(modelUrl('encoder_model.onnx'), options);
  try {
    const decoder = await InferenceSession.create(modelUrl('decoder_model.onnx'), options);
    return { Tensor, encoder, decoder, tokens, special };
  } catch (error) {
    await encoder.release();
    throw error;
  }
}

function getModel() {
  if (!loaded) {
    loaded = loadModel().catch((error) => {
      loaded = undefined;
      throw error;
    });
  }
  return loaded;
}

const byteByChar = new Map();
let extraCodePoint = 256;
for (let byte = 0; byte < 256; byte++) {
  const printable = (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || (byte >= 174);
  byteByChar.set(String.fromCodePoint(printable ? byte : extraCodePoint++), byte);
}

function decode(tokens, model) {
  const text = tokens.filter((id) => !model.special.has(id)).map((id) => model.tokens[id]).join('');
  const bytes = Uint8Array.from(text, (char) => byteByChar.get(char) ?? 63);
  return new TextDecoder().decode(bytes).trim();
}

function encodeImage(image) {
  if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height)
      || image.width < 1 || image.height < 1 || image.data?.length !== image.width * image.height * 4) {
    return null;
  }
  const { width, height, data } = image;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (data[index + 3] < 24 || Math.min(data[index], data[index + 1], data[index + 2]) > 214) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const source = new OffscreenCanvas(width, height);
  const sourceContext = source.getContext('2d');
  sourceContext.putImageData(image instanceof ImageData ? image : new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  const target = new OffscreenCanvas(IMAGE_SIDE, IMAGE_SIDE);
  const context = target.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, IMAGE_SIDE, IMAGE_SIDE);
  context.imageSmoothingQuality = 'high';
  const inkWidth = right - left + 1;
  const inkHeight = bottom - top + 1;
  const pad = Math.ceil(Math.max(3, inkHeight * 0.07));
  // Square-resize follows the released DeiT preprocessor for a tight image crop.
  const drawWidth = IMAGE_SIDE * inkWidth / (inkWidth + 2 * pad);
  const drawHeight = IMAGE_SIDE * inkHeight / (inkHeight + 2 * pad);
  context.drawImage(source, left, top, inkWidth, inkHeight,
    (IMAGE_SIDE - drawWidth) / 2, (IMAGE_SIDE - drawHeight) / 2, drawWidth, drawHeight);
  const rgba = context.getImageData(0, 0, IMAGE_SIDE, IMAGE_SIDE).data;
  const plane = IMAGE_SIDE * IMAGE_SIDE;
  const result = new Float32Array(3 * plane);
  for (let offset = 0; offset < plane; offset++) {
    for (let channel = 0; channel < 3; channel++) {
      result[channel * plane + offset] = rgba[4 * offset + channel] / 127.5 - 1;
    }
  }
  return result;
}

async function infer(input, model) {
  const encoded = await model.encoder.run({ [model.encoder.inputNames[0]]: input });
  const hidden = encoded[model.encoder.outputNames[0]];
  const ids = [START];
  try {
    for (let step = 0; step < MAX_TOKENS; step++) {
      const idsTensor = new model.Tensor('int64', BigInt64Array.from(ids, (id) => BigInt(id)), [1, ids.length]);
      try {
        const output = await model.decoder.run({ input_ids: idsTensor, encoder_hidden_states: hidden });
        const logits = output.logits;
        try {
          const size = logits.dims.at(-1);
          const start = logits.data.length - size;
          let best = 0;
          for (let id = 1; id < size; id++) {
            if (logits.data[start + id] > logits.data[start + best]) best = id;
          }
          if (best === END) return decode(ids.slice(1), model);
          ids.push(best);
        } finally {
          for (const tensor of Object.values(output)) tensor.dispose();
        }
      } finally {
        idsTensor.dispose();
      }
    }
    throw new Error('The formula exceeded the token limit.');
  } finally {
    for (const tensor of Object.values(encoded)) tensor.dispose();
  }
}

async function prepareRecognition(message) {
  const { id } = message;
  const send = (payload) => self.postMessage({ id, ...payload });
  if (!REQUIRED_WEB_APIS) {
    send({ type: 'error', reason: 'unsupported' });
    return;
  }
  try {
    const pixels = encodeImage(message.image);
    if (!pixels) {
      send({ type: 'error', reason: 'empty' });
      return;
    }
    if (!loaded) send({ type: 'progress', stage: 'loading' });
    const model = await getModel();
    prepared = {id, model, pixels};
    send({ type: 'ready' });
  } catch (error) {
    send({ type: 'error', reason: 'unavailable', detail: String(error.message ?? error) });
  }
}

async function runRecognition({id, model, pixels}) {
  const send = (payload) => self.postMessage({ id, ...payload });
  let input;
  try {
    input = new model.Tensor('float32', pixels, [1, 3, IMAGE_SIDE, IMAGE_SIDE]);
    send({ type: 'progress', stage: 'recognizing' });
    const latex = await infer(input, model);
    send(latex ? { type: 'result', latex } : { type: 'error', reason: 'inference' });
  } catch (error) {
    send({ type: 'error', reason: 'inference', detail: String(error.message ?? error) });
  } finally {
    input?.dispose();
  }
}

self.addEventListener('message', ({ data }) => {
  if (data?.type === 'prepare') {
    jobs = jobs.then(() => prepareRecognition(data));
  } else if (data?.type === 'run' || data?.type === 'cancel') {
    jobs = jobs.then(() => {
      if (prepared?.id !== data.id) return;
      const job = prepared;
      prepared = undefined;
      if (data.type === 'run') return runRecognition(job);
    });
  }
});
