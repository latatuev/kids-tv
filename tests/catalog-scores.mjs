import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const loader = readFileSync(new URL('../ydb-stage/index.html', import.meta.url), 'utf8');
const helpers = loader.slice(loader.indexOf('function scorePasses('), loader.indexOf('function applyAudiencePolicy('));
function video(id, scores, extra = {}) {
  return {id, source:{youtube:{video_id:id}}, meta:{child_scores:scores}, ...extra};
}
function menu(id) {
  return video(id, {}, {source:{youtube_collection:{slug:id}}});
}
function catalog(media, collections = [], items = []) {
  const ctx = vm.createContext({state:{media, collections, items}});
  vm.runInContext(helpers,ctx);
  return profiles => ctx.audienceCatalog(profiles);
}

test('inclusive individual and shared thresholds apply without saved shelves', () => {
  const find = catalog([
    video('a', {ilyusha:7, sonya:3, leva:3}),
    video('b', {ilyusha:6.9, sonya:9, leva:2.9}),
    video('c', {ilyusha:8, sonya:null, leva:8}),
    video('d', {ilyusha:10}, {enabled:false})
  ]);
  const cases = [
    [['ilyusha'], ['a','c']], [['sonya'], ['b']], [['leva'], ['c']],
    [['ilyusha','sonya'], ['a','b']], [['ilyusha','leva'], ['a','c']],
    [['sonya','leva'], ['a']], [['ilyusha','sonya','leva'], ['a']]
  ];
  for (const [profiles,expected] of cases)
    assert.deepEqual(Array.from(find(profiles).top,m=>m.id), expected);
});

test('a new series qualifies only through a common playable episode', () => {
  const rows = [menu('new'),menu('empty'),video('one',{ilyusha:9,sonya:2}),
    video('two',{ilyusha:1,sonya:8}),video('shared',{ilyusha:3,sonya:3},{parent_media_id:'new'})];
  const collections = [{id:'episodes',slug:'new'},{id:'empty',slug:'empty'}];
  const items = ['one','two'].map(media_id=>({collection_id:'episodes',media_id}));
  const pair = ['ilyusha','sonya'];
  const first = catalog(rows,collections,items)(pair);
  assert.deepEqual(Array.from(first.top,m=>m.id), ['new']);
  assert.deepEqual(Array.from(first.entries('episodes'),m=>m.id), ['shared']);
  items.push({collection_id:'episodes',media_id:'shared',enabled:false});
  const disabled = catalog(rows,collections,items)(pair);
  assert.equal(disabled.top.length,0);
  assert.equal(disabled.entries('episodes').length,0);
});
