import {h} from './shared-ui.js';

export const easyWriteTool = {
    id: 'easywrite',
    title: 'EasyWrite 手写公式',
    url: '/tools/easywrite/',
    cta: '体验 EasyWrite',
    category: 'research',
    sub: 'science',
    type: 'app',
    summary: '用鼠标、触屏或数位笔写下数学公式，在浏览器中生成可编辑的 LaTeX，也可导出裁边 PNG。',
    tags: ['手写识别', '数学公式', '公式识别', '画板', '笔记', 'LaTeX', 'OCR', 'PNG'],
    example: { ink: '½', output: '\\frac{1}{2}' }
};

export const builtinTools = [easyWriteTool];

export function renderBuiltinToolExample({example}) {
  return `<div class="works-hub-tool-example" aria-hidden="true"><span class="works-hub-tool-ink">${h(example.ink)}</span><span>→</span><code>${h(example.output)}</code></div>`;
}
