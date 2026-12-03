import { createHash, createHmac, randomUUID } from 'node:crypto';

const ALIYUN_HOST = 'dypnsapi.aliyuncs.com';
const ALIYUN_ENDPOINT = `https://${ALIYUN_HOST}/`;

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256Hex(key, data) {
  return createHmac('sha256', key).update(data).digest('hex');
}

function percentEncode(str) {
  return encodeURIComponent(String(str))
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

export function isSmsAuthConfigured(env = process.env) {
  return Boolean(
    env.ALIYUN_SMS_ACCESS_KEY_ID?.trim() &&
    env.ALIYUN_SMS_ACCESS_KEY_SECRET?.trim() &&
    env.ALIYUN_SMS_SIGN_NAME?.trim() &&
    env.ALIYUN_SMS_TEMPLATE_CODE?.trim()
  );
}

export function signAcs3Request({
  method = 'POST',
  pathname = '/',
  query = {},
  headers = {},
  body = '',
  accessKeyId,
  accessKeySecret
}) {
  const payloadHash = sha256Hex(body);
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    lowerHeaders[k.toLowerCase()] = String(v).trim();
  }
  lowerHeaders['x-acs-content-sha256'] = payloadHash;
  lowerHeaders.host = ALIYUN_HOST;

  const signedHeaderKeys = Object.keys(lowerHeaders)
    .filter((k) => k === 'host' || k === 'content-type' || k.startsWith('x-acs-'))
    .sort();

  const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${lowerHeaders[k]}\n`).join('');
  const signedHeaders = signedHeaderKeys.join(';');

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(query[k])}`)
    .join('&');

  const canonicalRequest = [
    method.toUpperCase(),
    pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const stringToSign = `ACS3-HMAC-SHA256\n${sha256Hex(canonicalRequest)}`;
  const signature = hmacSha256Hex(accessKeySecret, stringToSign);
  const authorization = `ACS3-HMAC-SHA256 Credential=${accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`;

  return {
    authorization,
    payloadHash,
    signedHeaders,
    canonicalRequest,
    stringToSign
  };
}

export async function sendAliyunVerifySms({
  phone,
  code,
  fetchImpl = fetch,
  env = process.env
}) {
  if (!isSmsAuthConfigured(env)) {
    throw Object.assign(new Error('短信服务尚未配置'), { status: 503 });
  }

  const accessKeyId = env.ALIYUN_SMS_ACCESS_KEY_ID.trim();
  const accessKeySecret = env.ALIYUN_SMS_ACCESS_KEY_SECRET.trim();
  const signName = env.ALIYUN_SMS_SIGN_NAME.trim();
  const templateCode = env.ALIYUN_SMS_TEMPLATE_CODE.trim();
  const schemeName = (env.ALIYUN_SMS_SCHEME_NAME || '默认方案').trim();

  const cleanPhone = String(phone || '').replace(/^\+86/, '');
  const query = {
    PhoneNumber: cleanPhone,
    SignName: signName,
    TemplateCode: templateCode,
    TemplateParam: JSON.stringify({ code: String(code), min: '5' }),
    SchemeName: schemeName
  };

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const nonce = randomUUID();
  const body = '';
  const baseHeaders = {
    'x-acs-action': 'SendSmsVerifyCode',
    'x-acs-version': '2017-05-25',
    'x-acs-date': nowIso,
    'x-acs-signature-nonce': nonce
  };

  const { authorization, payloadHash } = signAcs3Request({
    method: 'POST',
    pathname: '/',
    query,
    headers: baseHeaders,
    body,
    accessKeyId,
    accessKeySecret
  });

  const qs = Object.keys(query)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(query[k])}`)
    .join('&');

  const response = await fetchImpl(`${ALIYUN_ENDPOINT}?${qs}`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      ...baseHeaders,
      'x-acs-content-sha256': payloadHash,
      authorization
    }
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result.Code && result.Code !== 'OK')) {
    throw Object.assign(new Error(result.Message || '短信发送失败，请稍后重试'), { status: 502 });
  }
  return { ok: true, requestId: result.RequestId || null };
}
