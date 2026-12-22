import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { invalid } from './task-category.mjs';

export function searchDataDir() {
  return dirname(resolve(process.env.DATA_PATH || join(import.meta.dirname, '../../data/store.json')));
}
const configPath = () => join(searchDataDir(), 'admin-runtime-config.json');
const secrets = ['apiKey','githubToken','webSearchApiKey'];
const cap = key => key[0].toUpperCase() + key.slice(1);
const fail = () => { throw invalid('搜索配置格式不正确'); };

export function isOwnerAdmin(user) {
  if (user?.isAdmin !== true || user.isDemo || user.disabledAt || user.deletedAt) return false;
  const email = String(user.email || '').trim().toLowerCase();
  return String(user.id) === '3200969770' || /^3200969770@[^@\s]+$/.test(email);
}

export function maskSecret(value) {
  return !value ? '' : value.length <= 8 ? '****' : '****' + value.slice(-4);
}

function readOverrides() {
  try { return JSON.parse(readFileSync(configPath(), 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return {};
    throw invalid('无法读取搜索配置', 500);
  }
}

function defaults() {
  const env = process.env;
  return {
    searchLlm: {
      enabled: /^(true|1)$/i.test(env.SEARCH_LLM_ENABLED || ''),
      preset: env.SEARCH_LLM_PRESET || 'custom',
      baseUrl: env.SEARCH_LLM_BASE_URL || '',
      model: env.SEARCH_LLM_MODEL || '',
      apiKey: env.SEARCH_LLM_API_KEY || '',
      dailyLimit: Number(env.SEARCH_LLM_DAILY_LIMIT ?? 100)
    },
    externalSearch: {
      githubToken: env.GITHUB_TOKEN || '',
      webSearchProvider: env.WEB_SEARCH_PROVIDER || '',
      webSearchApiKey: env.WEB_SEARCH_API_KEY || ''
    },
    caseDeployment: { pinnedWorkIds: [] }
  };
}
function effective(overrides) {
  const config = defaults();
  for (const [name,section] of Object.entries(config)) {
    for (const key of Object.keys(section)) section[key] = overrides[name]?.[key] ?? section[key];
  }
  return config;
}
export function resolveEffectiveSearchConfig() { return effective(readOverrides()); }

export function publicAdminConfigView() {
  const view = resolveEffectiveSearchConfig();
  for (const section of Object.values(view)) {
    for (const key of secrets) if (Object.hasOwn(section,key)) {
      section['has' + cap(key)] = Boolean(section[key]);
      section[key] = maskSecret(section[key]);
    }
  }
  return view;
}

export function compilerEndpoint(base) {
  if (!base) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        /[?#\\]/.test(base) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
        /\.(localhost|local|internal|home|lan)$/.test(url.hostname)) return null;
    url.pathname = url.pathname.replace(/\/+$/, '');
    if (!url.pathname.endsWith('/chat/completions')) url.pathname = url.pathname.replace(/\/$/, '') + '/chat/completions';
    return url;
  } catch { return null; }
}

function validate(key,raw,publishedWorkIds) {
  if (key === 'pinnedWorkIds') {
    const allowed = new Set(publishedWorkIds);
    if (!Array.isArray(raw) || raw.some(id => typeof id !== 'string' || !allowed.has(id))) fail();
    const ids = [...new Set(raw)];
    if (ids.length > 10) fail();
    return ids;
  }
  if (key === 'enabled') {
    if (typeof raw !== 'boolean') fail();
    return raw;
  }
  if (key === 'dailyLimit') {
    if (!Number.isSafeInteger(raw) || raw < 0 || raw > 50000) fail();
    return raw;
  }
  if (typeof raw !== 'string' || raw.length > 2048 || /[\p{Cc}]/u.test(raw)) fail();
  const value = raw.trim();
  if (key === 'preset' && !['deepseek','gemini','qwen','custom'].includes(value)) fail();
  if (key === 'webSearchProvider' && !['','tavily','brave'].includes(value)) fail();
  if (key === 'baseUrl' && value && !compilerEndpoint(value)) fail();
  return value;
}

function prepareOverrides(patch, {publishedWorkIds = []} = {}) {
  const overrides = readOverrides();
  const before = effective(overrides);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail();
  for (const [name, changes] of Object.entries(patch)) {
    if (!Object.hasOwn(before,name) || !changes || typeof changes !== 'object' || Array.isArray(changes)) fail();
    const target = overrides[name] ??= {};
    const keys = secrets.filter(s => Object.hasOwn(before[name],s));
    for (const [key,raw] of Object.entries(changes)) {
      if (keys.some(s => key === 'clear' + cap(s))) {
        if (typeof raw !== 'boolean') fail();
        continue;
      }
      if (!Object.hasOwn(before[name],key)) fail();
      const value = validate(key,raw,publishedWorkIds);
      if (keys.includes(key) && (!value || value === maskSecret(before[name][key]))) continue;
      target[key] = value;
    }
    for (const key of keys) if (changes['clear' + cap(key)] === true) target[key] = '';
  }
  const next = effective(overrides);
  // Never forward an inherited key after a destination change.
  for (const [name,key,dest] of [['searchLlm','apiKey','baseUrl'],['externalSearch','webSearchApiKey','webSearchProvider']]) {
    if (before[name][dest] !== next[name][dest] && before[name][key] === next[name][key])
      overrides[name][key] = '';
    if (overrides[name]?.[key]) overrides[name][dest] = next[name][dest];
  }
  const previousSecrets = [before.searchLlm.apiKey,before.externalSearch.githubToken,before.externalSearch.webSearchApiKey];
  const currentSecrets = [next.searchLlm.apiKey,next.externalSearch.githubToken,next.externalSearch.webSearchApiKey];
  for (const secret of [...previousSecrets,...currentSecrets].filter(Boolean)) {
    if ([next.searchLlm.baseUrl,next.searchLlm.model].some(value=>value.includes(secret))) fail();
  }
  return overrides;
}

export function previewAdminConfig(patch) {
  return effective(prepareOverrides(patch));
}

export function publicApiConfig() {
  const overrides = readOverrides();
  const {searchLlm,externalSearch} = publicAdminConfigView();
  const envFields = [];
  const initial = defaults();
  const names = {enabled:'SEARCH_LLM_ENABLED',preset:'SEARCH_LLM_PRESET',baseUrl:'SEARCH_LLM_BASE_URL',
    model:'SEARCH_LLM_MODEL',apiKey:'SEARCH_LLM_API_KEY',dailyLimit:'SEARCH_LLM_DAILY_LIMIT',
    githubToken:'GITHUB_TOKEN',webSearchProvider:'WEB_SEARCH_PROVIDER',webSearchApiKey:'WEB_SEARCH_API_KEY'};
  for (const [name,section] of Object.entries({searchLlm,externalSearch})) {
    for (const key of Object.keys(initial[name])) {
      if (process.env[names[key]] && !Object.hasOwn(overrides[name]||{},key)) envFields.push(key);
      if (secrets.includes(key)) {
        section[key+'Mask'] = section[key];
        delete section[key];
      }
    }
  }
  return {searchLlm,externalSearch,usingEnv:envFields.length>0,envFields};
}

export function saveAdminConfig(patch, options) {
  const overrides = prepareOverrides(patch,options);
  const path = configPath();
  const tmp = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), {recursive:true});
  try {
    writeFileSync(tmp, JSON.stringify(overrides), {flag:'wx', mode:0o600, flush:true});
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  } finally { rmSync(tmp, {force:true}); }
  return publicAdminConfigView();
}
