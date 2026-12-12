import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync, randomUUID} from 'node:crypto';
import {mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {startTestServer} from '../helpers/test-server.mjs';
import {createEasyWriteStore} from '../../server/storage/easywrite-store.mjs';
import {defaultPageTheme, validatePageTheme} from '../../src/modules/work-page-theme.js';
import {contrastRatio, deriveDockTheme} from '../../src/modules/theme-contrast.js';
import {dockSearchRoute} from '../../src/modules/global-dock.js';

const password = 'Stage3FixtureOnly12!';
const now = '2026-12-02T08:30:00.000Z';
const actor = (id, extra = {}) => ({
  id, name: id, email: id + '@example.test', emailVerifiedAt: now,
  passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex'), ...extra
});
const work = (id, authorId, status = 'published') => ({
  id, authorId, status, title: id, summary: '本地测试', type: 'app', category: 'research',
  subCategory: 'science', stats: {}, versions: [], updatedAt: now
});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkSGFgYGBgYmBgYGBgAAAE2gBoikBLRwAAAABJRU5ErkJggg==', 'base64');
const webp = Buffer.from('UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoCAAIAAUAmJaACdLoB+AADsAD+98Rf/xZyMR2eb/5sCBmh86AAAA==', 'base64');
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzqiiivCPmj//Z', 'base64');
const media = (id, ownerId) => ({id, ownerId, mimeType: 'image/png', width: 2, height: 2, byteSize: png.length, status: 'ready'});
const workPath = '/api/me/works/one/page-theme';
const toolPath = '/api/easywrite/page-theme';
const publicWork = '/api/public/works/one';
const badInputs = [
  theme => { theme.colors.pageBg = '#fff'; },
  theme => { theme.colors.pageBg = '#ffffff\n'; },
  theme => { theme.colors.primary = '#fff; color:red'; },
  theme => { theme.colors.surfaceBlur = 21; },
  theme => { theme.colors.pageGradientAngle = -1; },
  theme => { theme.colors.surfaceOpacity = '1'; },
  theme => { theme.backgroundImage.url = 'https://third-party.test/image.png'; },
  theme => { theme.backgroundImage.url = '//third-party.test/image.png'; },
  theme => { theme.backgroundImage.url = 'data:image/html;base64,AAAA'; },
  theme => { theme.backgroundImage.url = 'javascript:alert(1)'; },
  theme => { theme.backgroundImage.url = '/api/public/community/media/known\n'; },
  theme => { theme.backgroundImage.url = '/api/public/community/media/known?html=yes'; },
  theme => { theme.backgroundImage.url = '/api/public/community/media/%2e%2e'; },
  theme => { theme.layout.blocks[0].visible = false; },
  theme => { theme.layout.blocks[1].visible = false; },
  theme => { theme.layout.blocks[1].colSpan = 2; },
  theme => { theme.layout.blocks[1].height = '300px'; },
  theme => { theme.layout.blocks[1].id = 'author_ip'; },
  theme => { theme.layout.blocks.pop(); },
  theme => { theme.typography.fontFamily = 'url(a)'; },
  theme => { theme.frame.style = 'css'; },
  theme => { theme.frame.radius = -1; },
  theme => { theme.frame.gap = 33; },
  theme => { theme.frame.shadow = 'url(a)'; },
  theme => { theme.frame.customCSS = '#global-dock{display:none}'; },
  theme => { Object.defineProperty(theme.colors, '__proto__', {value: {}, enumerable: true}); },
  theme => { theme.constructor = {}; }
];
function badTheme(update) {
  const theme = defaultPageTheme();
  update(theme);
  return theme;
}
function themeWith(url) {
  return {...defaultPageTheme(), backgroundImage: {url, blur: 0, overlayOpacity: 0.15}};
}
function request(server, path, {method = 'GET', body, cookie, origin = server.baseUrl, type, headers = {}} = {}) {
  const write = !['GET', 'HEAD'].includes(method);
  return fetch(server.baseUrl + path, {
    method,
    headers: {...(write ? {origin} : {}), ...(body !== undefined ? {'content-type': type || 'application/json'} : {}),
      ...(cookie ? {cookie} : {}), ...headers},
    body: type ? body : body === undefined ? undefined : JSON.stringify(body)
  });
}
async function login(server, id) {
  const response = await request(server, '/api/auth/login', {
    method: 'POST', body: {identifier: id + '@example.test', password}
  });
  assert.equal(response.status, 200);
  return response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
}

test('the shared schema accepts only its contract and contrast covers unknown alpha backdrops', () => {
  const defaults = defaultPageTheme();
  assert.deepEqual(validatePageTheme(defaults), defaults);
  for (const update of badInputs) assert.throws(() => validatePageTheme(badTheme(update)), TypeError);
  const draft = defaultPageTheme();
  Object.setPrototypeOf(draft.colors, {pageBg: '#ffffff'});
  assert.throws(() => validatePageTheme(draft), TypeError);
  for (const bg of ['#050505', '#ffffff', '#747474', '#838383', '#40A060', '#0098E8', '#00870f']) {
    const tokens = deriveDockTheme(bg, '#28543d', '#747474');
    const [r, g, b, alpha] = tokens['--dock-bg'].match(/[\d.]+/g).map(Number);
    const composited = underlay => '#' + [r, g, b].map(value =>
      Math.round(value * alpha + underlay * (1 - alpha)).toString(16).padStart(2, '0')).join('');
    for (const ground of [composited(0), composited(255), tokens['--dock-control-bg']]) {
      for (const foreground of ['--dock-ink', '--dock-muted']) assert.ok(contrastRatio(tokens[foreground], ground) >= 4.5, bg);
    }
    assert.ok(contrastRatio(tokens['--dock-accent-ink'], tokens['--dock-accent']) >= 4.5);
    assert.ok(alpha < 1);
  }
  assert.deepEqual(dockSearchRoute('models', 'OCR'), {view: 'models', q: 'OCR'});
  assert.deepEqual(dockSearchRoute('applications', '论文'), {view: 'info', mode: 'search', q: '论文'});
  assert.deepEqual(dockSearchRoute('works', 'mj: 2601.00001'), {view: 'work', id: 'MJ:2601.00001'});
});

test('pageTheme APIs protect both authors, share safe image validation, and publish only active references', async t => {
  const fixture = {
    users:[actor('owner'), actor('other'), actor('admin',{isAdmin:true}), actor('inactive',{disabledAt:now})],
    sellers:[], demands:[], portfolios:[], orders:[],
    rooms:[{id:'own-room',buyerId:'owner',sellerId:'other'},{id:'someone-room',buyerId:'other',sellerId:'admin'}],
    messages:[
      {roomId:'own-room',senderId:'other',createdAt:now,text:'private message fixture'},
      {roomId:'someone-room',senderId:'admin',createdAt:now,text:'private other fixture'}
    ],
    communityNotifications:[{id:'notice',recipientId:'owner',actorId:'other',postId:'post',replyId:'reply',type:'community_reply',createdAt:now,readAt:null}],
    communityMedia:[media('visible','other'),media('private','other'),media('inactive-cover','inactive')],
    communityPosts:[{id:'public-post',authorId:'other',title:'本地公开图片',topic:'general',body:'图片说明',imageIds:['visible'],
      status:'published',visibility:'public',version:1,createdAt:now,publishedAt:now,updatedAt:now}],
    creatorWorks:[
      work('one','owner'), work('two','owner'), work('three','other'),
      {...work('inactive-work','inactive'),coverImages:[{id:'inactive-cover'}]}
    ]
  };
  const server = await startTestServer({businessFixture:fixture});
  t.after(()=>server.stop());
  const dir = join(server.paths.dir,'community-media');
  mkdirSync(dir);
  for (const id of ['visible','private','inactive-cover']) writeFileSync(join(dir,id+'.png'),png);
  const [owner, other, admin] = await Promise.all(['owner','other','admin'].map(id=>login(server,id)));
  const get = (path,cookie) => request(server,path,{cookie});
  const set = (path,cookie,body,origin) => request(server,path,{cookie,body,origin,method:'PUT'});
  const reset = (path,cookie,origin) => request(server,path,{cookie,origin,method:'DELETE'});
  const upload = (path,cookie,body = png,type = 'image/png',origin) => request(server,path+'/background',{method:'POST',cookie,type,body,origin});
  assert.deepEqual(await (await get('/api/me/session')).json(),{user:null,messageActivity:[],discussionUnread:0});
  const session = await get('/api/me/session',owner);
  assert.equal(session.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await session.json(),{
    user:{id:'owner',name:'owner',avatarUrl:null,isDemo:false},
    messageActivity:[{roomId:'own-room',latestAt:now}],discussionUnread:1
  });
  assert.equal((await set('/api/admin/works/easywrite',admin,{creatorId:'owner'})).status,200);
  assert.equal((await set('/api/easywrite',owner,{limit:null})).status,200);
  assert.equal((await (await get(publicWork)).json()).work.pageTheme,null);
  assert.equal((await (await get('/api/me/works',owner)).json()).items.find(row=>row.id==='one').pageTheme,null);
  for (const path of [workPath,toolPath]) {
    for (const forbidden of [other,admin]) {
      assert.equal((await set(path,forbidden,defaultPageTheme())).status,403);
      assert.equal((await reset(path,forbidden)).status,403);
      assert.equal((await upload(path,forbidden)).status,403);
    }
    assert.equal((await set(path,undefined,defaultPageTheme())).status,401);
    assert.equal((await reset(path)).status,401);
    assert.equal((await upload(path)).status,401);
    assert.equal((await set(path,owner,defaultPageTheme(),'https://other.test')).status,403);
    assert.equal((await reset(path,owner,'https://other.test')).status,403);
    assert.equal((await upload(path,owner,png,'image/png','https://other.test')).status,403);
    for (const update of badInputs) assert.equal((await set(path,owner,badTheme(update))).status,400);
    for (const id of ['private','inactive-cover','missing']) {
      assert.equal((await set(path,owner,themeWith('/api/public/community/media/'+id))).status,400);
    }
    const communityUrl='/api/public/community/media/visible';
    assert.equal((await set(path,owner,themeWith(communityUrl))).status,200);
    const image=await get(communityUrl);
    assert.equal(image.status,200);
    assert.equal(image.headers.get('cross-origin-resource-policy'),'same-origin');
    assert.equal((await upload(path,owner,Buffer.from('<svg/>'),'image/svg+xml')).status,400);
    assert.equal((await upload(path,owner,png.subarray(0,16))).status,400);
    assert.equal((await upload(path,owner,png,'image/jpeg')).status,400);
    assert.equal((await upload(path,owner,Buffer.alloc(5*1024*1024+1))).status,400);
  }

  for (const [mime,bytes] of [['image/png',png],['image/jpeg',jpeg],['image/webp',webp]]) {
    const uploaded=await upload(workPath,owner,bytes,mime);
    assert.equal(uploaded.status,201);
    const {backgroundImage}=await uploaded.json();
    assert.equal(backgroundImage.mimeType,mime);
    assert.equal(backgroundImage.width,2);
    const url=backgroundImage.url;
    assert.equal((await get(url)).status,404);
    const repeat=await upload(workPath,owner,bytes,mime);
    assert.deepEqual((await repeat.json()).backgroundImage,backgroundImage);
    for (const [path,cookie] of [['/api/me/works/two/page-theme',owner],['/api/me/works/three/page-theme',other],[toolPath,owner]]) {
      assert.equal((await set(path,cookie,themeWith(url))).status,400);
    }
    const theme=themeWith(url);
    assert.deepEqual(await (await set(workPath,owner,theme)).json(),{pageTheme:theme});
    assert.deepEqual((await (await get(publicWork)).json()).work.pageTheme,theme);
    assert.deepEqual((await (await get('/api/me/works',owner)).json()).items.find(row=>row.id==='one').pageTheme,theme);
    const asset = await get(url);
    assert.equal(asset.status,200);
    assert.equal(asset.headers.get('cross-origin-resource-policy'),'same-origin');
    assert.equal(asset.headers.get('x-content-type-options'),'nosniff');
    assert.equal(asset.headers.get('content-type'),mime);
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),bytes);
    const head=await request(server,url,{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(await head.text(),'');
    assert.deepEqual(await (await reset(workPath,owner)).json(),{pageTheme:null});
    assert.equal((await (await get(publicWork)).json()).work.pageTheme,null);
    assert.equal((await get(url)).status,404);
  }
  const toolUpload=await upload(toolPath,owner);
  assert.equal(toolUpload.status,201);
  const url=(await toolUpload.json()).backgroundImage.url;
  assert.equal((await get(url)).status,404);
  assert.equal((await set(workPath,owner,themeWith(url))).status,400);
  const toolTheme=themeWith(url);
  assert.equal((await set(toolPath,owner,toolTheme)).status,200);
  assert.equal((await get(url)).status,200);
  const {pageTheme,limit,author}=await (await get('/api/easywrite')).json();
  assert.deepEqual(pageTheme,toolTheme);
  assert.equal(limit,null);
  assert.equal(author.id,'owner');
  assert.deepEqual(await (await reset(toolPath,owner)).json(),{pageTheme:null});
  assert.equal((await get(url)).status,404);
  assert.equal((await set(toolPath,owner,toolTheme)).status,200);
  assert.equal((await set('/api/admin/works/easywrite',admin,{creatorId:'other'})).status,200);
  assert.equal((await (await get('/api/easywrite')).json()).pageTheme,null);
  assert.equal((await get(url)).status,404);
  assert.equal((await set(toolPath,other,toolTheme)).status,400);
  assert.equal(readdirSync(join(server.paths.dir,'work-theme-media')).some(name=>name.startsWith('.upload-')),false);

  const tool = await get('/tools/easywrite/');
  assert.equal(tool.headers.get('cross-origin-opener-policy'),'same-origin');
  assert.equal(tool.headers.get('cross-origin-embedder-policy'),'require-corp');
  const csp=tool.headers.get('content-security-policy');
  for (const directive of ["default-src 'none'","img-src 'self'","style-src 'self'","script-src 'self' 'wasm-unsafe-eval'","form-action 'none'"]) {
    assert.ok(csp.split('; ').includes(directive));
  }
  assert.doesNotMatch(csp,/unsafe-inline/);
  for (const asset of ['global-dock.js','theme-contrast.js','work-page-theme.js','page-theme-style.js','global-dock.css','page-theme.css']) {
    const isolated = await get('/tools/easywrite/dock/'+asset);
    assert.equal(isolated.status,200);
    assert.equal(isolated.headers.get('cross-origin-resource-policy'),'same-origin');
    if (asset === 'global-dock.js' || asset === 'global-dock.css') {
      const shared = await get((asset.endsWith('.js') ? '/modules/' : '/styles/') + asset);
      assert.equal(shared.status, 200);
      assert.equal(await isolated.text(), await shared.text());
    }
  }
  assert.equal((await get('/tools/easywrite/dock/redesign.js')).status,404);
});

test('a pre-theme EasyWrite SQLite database keeps the author, open mode and recognition ledger through migration', async t => {
  const server=await startTestServer();
  t.after(()=>server.stop());
  const file=join(server.paths.dir,'legacy-easywrite.sqlite');
  const id=randomUUID();
  const old=new DatabaseSync(file);
  old.exec(`
    CREATE TABLE trial (id INTEGER PRIMARY KEY CHECK (id = 1), author_id TEXT, recognition_limit INTEGER CHECK (recognition_limit >= 0)) STRICT;
    INSERT INTO trial (id, author_id, recognition_limit) VALUES (1, 'owner', NULL);
    CREATE TABLE recognitions (user_id TEXT NOT NULL, request_id TEXT NOT NULL, PRIMARY KEY (user_id, request_id)) STRICT, WITHOUT ROWID;
  `);
  old.prepare('INSERT INTO recognitions (user_id, request_id) VALUES (?, ?)').run('other',id);
  old.close();

  const migrated=createEasyWriteStore(file);
  assert.deepEqual(migrated.read('other'),{authorId:'owner',recognitionLimit:null,used:1,pageTheme:null});
  assert.throws(()=>migrated.saveTheme('other',defaultPageTheme()),{status:403});
  migrated.saveTheme('owner',defaultPageTheme());
  migrated.saveLimit('owner',2);
  const receipt=migrated.authorize('other',{requestId:id,viewerId:'other',automatic:false},()=>true);
  assert.equal(receipt.trial.used,1);
  migrated.close();
  const reopened=createEasyWriteStore(file);
  try {
    assert.deepEqual(reopened.read('other'),{authorId:'owner',recognitionLimit:2,used:1,pageTheme:defaultPageTheme()});
    reopened.bindAuthor('other');
    assert.deepEqual(reopened.read('other'),{authorId:'other',recognitionLimit:0,used:1,pageTheme:null});
  } finally {
    reopened.close();
  }
});
