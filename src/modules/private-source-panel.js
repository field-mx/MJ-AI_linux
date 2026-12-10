import {h} from './shared-ui.js';
import {decryptPrivateSource, encryptPrivateSource, validPrivateSourcePassword} from './private-source-crypto.js';
import {PRIVATE_SOURCE_ZIP_LIMIT} from './private-source-format.js';

export function renderPrivateSourcePanel({endpoint, ownerId} = {}) {
  return `<section class="work-private-source" id="private-source" tabindex="-1" aria-labelledby="work-private-source-title"${endpoint
    ? ` data-private-source-endpoint="${h(endpoint)}" data-private-source-owner="${h(ownerId)}"` : ''}>
    <h2 id="work-private-source-title">作者私有源包</h2>
    ${endpoint ? `<p>ZIP 在当前浏览器加密，平台只保存密文。请单独保管加密口令，遗忘后无法恢复。</p>
    <div class="work-private-source-forms">
      <form class="portal-form" method="post" data-private-source-upload>
        <label>选择 ZIP 源包（最多 50 MiB）<input type="file" accept=".zip,application/zip" data-private-source-file required></label>
        <label>加密口令<input type="password" data-private-source-password minlength="12" maxlength="256" autocomplete="new-password" required></label>
        <label>确认口令<input type="password" data-private-source-confirm minlength="12" maxlength="256" autocomplete="new-password" required></label>
        <p class="work-editor-hint">使用至少 12 个字符的独立口令。保存后会替换当前密文。</p>
        <button type="submit" class="primary-button" disabled>加密并保存</button>
        <p class="work-editor-status" data-private-source-upload-status role="status"></p>
      </form>
      <form class="portal-form" method="post" data-private-source-decrypt>
        <p data-private-source-state role="status">正在检查源包…</p>
        <label>解密口令<input type="password" data-private-source-unlock maxlength="256" autocomplete="off" required></label>
        <button type="submit" class="secondary-button" disabled>解密并下载 ZIP</button>
        <p class="work-editor-status" data-private-source-decrypt-status role="status"></p>
      </form>
    </div>
    <p class="work-editor-hint">私有源包独立于公开投稿、审核和在线试用。解密后的 ZIP 是普通文件，请自行保管。</p>`
      : '<p>保存草稿后，从「我的作品」重新打开编辑页，即可上传私有源包。</p>'}
  </section>`;
}

async function responseMessage(response, fallback) {
  const data = await response.json().catch(() => null);
  return data?.error || fallback;
}

function downloadZip(zip) {
  const url = URL.createObjectURL(zip);
  const link = document.createElement('a');
  link.href = url;
  link.download = '源包.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function mountPrivateSourcePanel(content, signal) {
  const section = content.querySelector('[data-private-source-endpoint]');
  if (!section) return;
  content.querySelector('[data-private-source-jump]')?.addEventListener('click', () => {
    section.scrollIntoView({block: 'start'});
    section.focus({preventScroll: true});
  }, {signal});
  const endpoint = section.dataset.privateSourceEndpoint;
  const upload = section.querySelector('[data-private-source-upload]');
  const decrypt = section.querySelector('[data-private-source-decrypt]');
  const state = decrypt.querySelector('[data-private-source-state]');
  if (!globalThis.crypto?.subtle) {
    state.textContent = '请使用支持 Web Crypto 的浏览器，通过 HTTPS 打开本页。';
    return;
  }

  const authHeader = {'x-private-source-owner': encodeURIComponent(section.dataset.privateSourceOwner)};
  const file = upload.querySelector('[data-private-source-file]');
  const password = upload.querySelector('[data-private-source-password]');
  const confirm = upload.querySelector('[data-private-source-confirm]');
  const unlock = decrypt.querySelector('[data-private-source-unlock]');
  const uploadStatus = upload.querySelector('[data-private-source-upload-status]');
  const decryptStatus = decrypt.querySelector('[data-private-source-decrypt-status]');
  let occupied = false;
  let busy = true;

  function updateButtons() {
    upload.querySelector('button').disabled = busy;
    decrypt.querySelector('button').disabled = busy || !occupied;
    unlock.disabled = !occupied;
  }

  function refreshState() {
    state.textContent = occupied ? '已保存加密源包' : '尚未保存加密源包';
    updateButtons();
  }

  function request(options) {
    return fetch(endpoint, {signal, credentials: 'same-origin', cache: 'no-store', ...options,
      headers: {...authHeader, ...options.headers}});
  }

  async function checkSavedSource() {
    try {
      const result = await request({method: 'HEAD'});
      busy = false;
      if (result.status === 200 || result.status === 204) {
        occupied = result.status === 200;
        refreshState();
        return;
      }
      state.textContent = '暂时无法确认私有源包，请重新打开本页。';
    } catch {
      if (!signal.aborted) state.textContent = '暂时无法读取私有源包，请刷新后重试。';
    }
  }

  upload.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const zip = file.files[0];
    let secret = password.value;
    if (!zip || !/\.zip$/i.test(zip.name)) {
      uploadStatus.textContent = '请选择 ZIP 源包。';
      return;
    }
    if (zip.size > PRIVATE_SOURCE_ZIP_LIMIT) {
      uploadStatus.textContent = 'ZIP 源包不能超过 50 MiB。';
      return;
    }
    if (!validPrivateSourcePassword(secret) || secret !== confirm.value) {
      uploadStatus.textContent = secret !== confirm.value ? '两次输入的口令不一致。' : '请输入 12 至 256 个字符的独立加密口令。';
      return;
    }
    password.value = '';
    confirm.value = '';
    busy = true;
    updateButtons();
    uploadStatus.textContent = '正在本地加密…';
    try {
      const encrypted = await encryptPrivateSource(await zip.arrayBuffer(), secret);
      secret = '';
      signal.throwIfAborted();
      uploadStatus.textContent = '正在保存密文…';
      const response = await request({method: 'PUT', body: encrypted,
        headers: {'content-type': 'application/octet-stream'}});
      if (!response.ok) throw new Error(await responseMessage(response, '密文保存失败。'));
      occupied = true;
      file.value = '';
      decryptStatus.textContent = '';
      uploadStatus.textContent = '加密源包已保存。';
      refreshState();
    } catch (error) {
      if (!signal.aborted) uploadStatus.textContent = error.message || '加密源包保存失败。';
    } finally {
      secret = '';
      busy = false;
      updateButtons();
    }
  }, {signal});

  decrypt.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !occupied) return;
    let secret = unlock.value;
    unlock.value = '';
    busy = true;
    updateButtons();
    decryptStatus.textContent = '正在读取密文…';
    try {
      const response = await request({method: 'GET'});
      if (!response.ok) throw new Error(await responseMessage(response, '密文读取失败。'));
      decryptStatus.textContent = '正在本地解密…';
      const zip = await decryptPrivateSource(await response.arrayBuffer(), secret);
      signal.throwIfAborted();
      downloadZip(zip);
      decryptStatus.textContent = '已解密并下载 ZIP。';
    } catch (error) {
      if (!signal.aborted) decryptStatus.textContent = error.message || '源包解密失败。';
    } finally {
      secret = '';
      busy = false;
      updateButtons();
    }
  }, {signal});

  void checkSavedSource();
}
