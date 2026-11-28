"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const engine=require("./recommendations-v1.js");

function item(id,score=9,meta={},extra={}){
 return {id,title:id,enabled:true,content_kind:"video",
 source:{kinopub:{id:"1234"}},meta:{child_scores:{ilyusha:score,sonya:3,leva:3},
 publication_status:"published",lifecycle:{catalog_status:"published",test_status:"untested"},...meta},...extra};
}
function certified(profile="ilyusha"){
 return {child_release_v1:{
  approved:true,children:{[profile]:true},
  full_content_reviewed:true,exact_media_verified:true,full_playback_verified:true,
  device_coverage:["ipad","xiaomi"]
 },lifecycle:{catalog_status:"published",test_status:"passed"}};
}
function snap(media,items=[],collections=[{id:"child-a",enabled:true,display:{profile:"ilyusha"}}],profile="ilyusha"){
 return engine.snapshot({profile,media,collections,items});
}

test("approved score without technical and content certification remains pending",()=>{
 const x=snap([item("candidate",10)]);
 assert.deepEqual(x.new_auto_approved_ids,[]);
 assert.equal(x.pending[0].reason,"missing_full_release_certification");
});
test("complete review, two-device playback certificate, valid source and score approve",()=>{
 const x=snap([item("ready",9,certified())]);
 assert.deepEqual(x.new_auto_approved_ids,["ready"]);
});
test("existing manual shelf is preserved even if score below dynamic threshold",()=>{
 const x=snap([item("legacy",4)],[{collection_id:"child-a",media_id:"legacy",enabled:true}]);
 assert.deepEqual(x.configured_shelf_ids,["legacy"]);
 assert.deepEqual(x.new_auto_approved_ids,[]);
});
test("every release certificate field fails closed",()=>{
 const base=certified();
 const mutations=[
  x=>delete x.child_release_v1.approved,
  x=>delete x.child_release_v1.full_content_reviewed,
  x=>delete x.child_release_v1.exact_media_verified,
  x=>delete x.child_release_v1.full_playback_verified,
  x=>x.child_release_v1.device_coverage=["ipad"],
  x=>x.child_release_v1.children.ilyusha=false,
  x=>x.lifecycle.test_status="untested",
  x=>x.curation_confidence={level:"low"},
  x=>x.lifecycle.evaluation_status="evaluated_preliminary"
 ];
 for(const mutate of mutations){
  const x=structuredClone(base);mutate(x);
  assert.equal(snap([item("fail",9,x)]).new_auto_approved_ids.length,0);
 }
});
test("hidden or manually blocked items never auto publish",()=>{
 for(const meta of [{publication_status:"hidden_pending_playback"},
  {lifecycle:{catalog_status:"hidden",test_status:"passed"}},
  {manual_hidden:true},{manual_blocked:true},{child_playback_ready:false},{technical_test:true}]){
  const x=snap([item("fail",10,{...certified(),...meta})]);
  assert.deepEqual(x.new_auto_approved_ids,[]);
 }
});
test("YouTube explicitly disallowed embed is rejected even if certified",()=>{
 const x=snap([{...item("youtube",10,certified()),source:{youtube:{video_id:"abc",embed_allowed:false}}}]);
 assert.deepEqual(x.new_auto_approved_ids,[]);
});
test("container, nested episode and film franchise parent are not bulk approved",()=>{
 const rows=[{...item("container",9,certified()),source:{youtube_collection:{slug:"abc"}}},
 item("nested",9,certified(),{parent_media_id:"some-parent"}),
 item("franchise",9,{...certified(),group_kind:"film_franchise"})];
 assert.equal(snap(rows).new_auto_approved_ids.length,0);
});
test("score missing, malformed and below threshold never auto publish",()=>{
 const rows=[item("low",7,certified()),item("missing",null,certified()),item("broken","N/A",certified())];
 assert.equal(snap(rows).new_auto_approved_ids.length,0);
});
test("profiles isolated, no implicit cross-child approval",()=>{
 const media=[item("only-ilyusha",10,certified("ilyusha"))];
 assert.deepEqual(snap(media,[],undefined,"ilyusha").new_auto_approved_ids,["only-ilyusha"]);
 assert.deepEqual(snap(media,[],undefined,"sonya").new_auto_approved_ids,[]);
});
test("disabled item/collection or hidden collection cannot create legacy shelf",()=>{
 const collections=[{id:"hidden",enabled:true,display:{profile:"ilyusha",hidden:true}},
 {id:"disabled",enabled:false,display:{profile:"ilyusha"}}];
 const items=[{collection_id:"hidden",media_id:"one",enabled:true},
 {collection_id:"disabled",media_id:"one",enabled:true}];
 assert.deepEqual(snap([item("one",7)],items,collections).configured_shelf_ids,[]);
});
test("results deterministic, stable by rating, then Russian title, then ID",()=>{
 const rows=[item("Я",8,certified()),item("А",8,certified()),item("Б",9,certified())];
 const one=snap(rows),two=snap([...rows].reverse());
 assert.deepEqual(one.new_auto_approved_ids,["Б","А","Я"]);
 assert.deepEqual(one.new_auto_approved_ids,two.new_auto_approved_ids);
});
test("unknown profile and invalid threshold are rejected",()=>{
 assert.throws(()=>engine.snapshot({profile:"intruder"}),/unknown_child_profile/);
 assert.throws(()=>engine.snapshot({profile:"ilyusha",threshold:-1}),/invalid_score_threshold/);
});

test("video selector never counts audio and never presents hidden high-score items as candidates",()=>{
 const audio={...item("audio",10,certified()),content_kind:"audio"};
 const hidden=item("hidden",10,{...certified(),publication_status:"hidden_pending_playback"});
 const pending=item("pending",9);
 const s=snap([audio,hidden,pending]);
 assert.equal(s.totals.media_rows_seen,2);
 assert.equal(s.totals.pending,1);
 assert.deepEqual(s.pending.map(x=>x.id),["pending"]);
 assert.deepEqual(s.new_auto_approved_ids,[]);
});
