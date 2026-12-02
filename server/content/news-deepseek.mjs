export function isDeepSeekEnabled() {
  return Boolean(process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.trim());
}

export async function generateNewsBriefWithDeepSeek(
  { title, rawSnippet = '', headings = [], originalLanguage = 'zh', sourceName = '' },
  {
    fetchImpl = fetch,
    apiKey = process.env.DEEPSEEK_API_KEY,
    baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    model = process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    signal
  } = {}
) {
  try {
    const key = String(apiKey || '').trim();
    const snippet = String(rawSnippet || '').trim();
    if (!key || !title || snippet.length < 80) return null;

    const endpoint = `${String(baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '')}/chat/completions`;
    const systemPrompt = [
      '你是严谨的 AI 行业技术编辑。请严格基于提供的原标题、小节大纲与原文摘录输出简体中文 JSON。',
      '硬性要求：',
      '1. 严禁编造原文未出现的数字、性能指标、发布时间或功能；',
      '2. 禁止空泛套话（如“颠覆性”“开启新纪元”“值得关注的是”“综上所述”），用克制、具体、直接的语言表达；',
      '3. 返回 JSON 字段：',
      '   - tldr: 20~120 字核心速览，说清做了什么、有什么具体结果',
      '   - corePoints: 2~5 条具体关键要点（字符串数组）',
      '   - whyItMatters: 20~180 字实用价值与适用前提/限制',
      '   - keyEntities: 最多 5 个涉及的公司/模型/工具名称（字符串数组）'
    ].join('\n');

    const userPrompt = [
      `来源：${sourceName || '公开来源'}（原语言：${originalLanguage}）`,
      `原标题：${title}`,
      headings.length ? `原文小节：${headings.slice(0, 6).join(' / ')}` : '',
      `原文摘录：\n${snippet.slice(0, 800)}`
    ].filter(Boolean).join('\n\n');

    const timeoutSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000);

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      signal: timeoutSignal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });

    if (!response.ok) return null;
    const payload = await response.json();
    const rawContent = payload?.choices?.[0]?.message?.content;
    if (!rawContent) return null;

    const parsed = JSON.parse(rawContent);
    const tldr = String(parsed.tldr || '').trim().slice(0, 200);
    const corePoints = Array.isArray(parsed.corePoints)
      ? parsed.corePoints.map((p) => String(p || '').trim()).filter(Boolean).slice(0, 5)
      : [];
    const whyItMatters = String(parsed.whyItMatters || '').trim().slice(0, 240);
    const keyEntities = Array.isArray(parsed.keyEntities)
      ? [...new Set(parsed.keyEntities.map((e) => String(e || '').trim()).filter(Boolean))].slice(0, 5)
      : [];

    if (!tldr || !corePoints.length) return null;
    return {
      tldr,
      corePoints,
      whyItMatters: whyItMatters || null,
      keyEntities,
      model,
      generatedAt: new Date().toISOString(),
      version: 1
    };
  } catch {
    return null;
  }
}

export async function translateAndSummarizeWithDeepSeek(input, options = {}) {
  const brief = await generateNewsBriefWithDeepSeek({
    title: input.title,
    rawSnippet: input.rawSnippet || (Array.isArray(input.paragraphs) ? input.paragraphs.join(' ') : ''),
    headings: input.headings || [],
    originalLanguage: input.originalLanguage || 'en',
    sourceName: input.sourceName || ''
  }, options);
  if (!brief) return null;
  return {
    displayTitle: String(input.title || '').slice(0, 100),
    capabilityHeadline: (brief.whyItMatters || brief.tldr).slice(0, 48),
    summary: brief.tldr,
    editorialInsight: brief.whyItMatters || null,
    aiBrief: brief
  };
}
