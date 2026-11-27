import test from 'node:test';
import assert from 'node:assert/strict';
import { publicCommunityPosts, publicCommunityPost } from '../../server/domain/community.mjs';
import { publicCommunityDiscussion } from '../../server/domain/community-discussion-public.mjs';
import { renderReplies } from '../../src/pages/community-discussion.js';

const at = '2026-11-18T12:00:00Z';
const author = { id:'author', name:'公开作者' };
const post = (id, imageIds) => ({
  id, imageIds, authorId:author.id, body:'可以阅读的正文', title:'长标题', subtitle:'简短说明',
  topic:'practice', status:'published', visibility:'public', version:1, publishedAt:at, updatedAt:at
});
const base = () => ({
  users:[author], communityPosts:[post('first',[]), post('second',['cover'])],
  communityMedia:[{ id:'cover', ownerId:author.id, mimeType:'image/png', byteSize:10,
    width:30, height:20, status:'ready' }]
});

test('image filtering precedes pagination and preserves old post access', () => {
  const store = base();
  const page = publicCommunityPosts(store,{format:'illustrated',q:'简短说明',limit:1});
  assert.equal(page.total,1);
  assert.equal(page.items[0].id,'second');
  assert.equal(page.items[0].subtitle,'简短说明');
  assert.deepEqual(publicCommunityPosts(store,{format:'text'}).items.map(row=>row.id),['first']);
  assert.equal(publicCommunityPost(store,'first').item.body,'可以阅读的正文');
});

test('a child-reply deep link selects its thread page, including when its root is hidden', () => {
  const store = base();
  store.communityReplies = Array.from({length:13},(_,i)=>({
    id:'r'+String(i).padStart(2,'0'), postId:'second', authorId:author.id,
    version:1, status:'published', body:'回复 '+i, replyToId:i?'r00':null, publishedAt:at, updatedAt:at
  }));
  const page = publicCommunityDiscussion(store,'second',{threaded:'1',replyId:'r12'}).replies;
  assert.equal(page.total,1);
  assert.equal(page.threads[0].page,2);
  assert.equal(page.threads[0].items.at(-1).id,'r12');
  store.communityReplies[0].moderationHidden = true;
  const open = publicCommunityDiscussion(store,'second',{threaded:'1',replyId:'r12',limit:4}).replies;
  assert.equal(open.page,3);
  assert.equal(open.items.at(-1).id,'r12');
  assert.equal(open.items.at(-1).replyTo.available,false);
  const missingPage = publicCommunityDiscussion(store,'second',{threaded:'1',page:4,limit:4}).replies;
  assert.match(renderReplies(missingPage,{view:'post',id:'second'}),/上一页/);
});
