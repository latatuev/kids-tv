import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const html=await readFile('ydb-stage/youtube-check.html','utf8');
const mock=`window.YT={Player:class {
 constructor(frame,opt){this.id=new URL(frame.src).pathname.split('/').at(-1);this.time=0;this.state=0;this.events=opt.events;this.mode=window.testMode;this.destroyed=false;window.mockPlayers=(window.mockPlayers||0)+1;setTimeout(()=>{if(!this.destroyed)opt.events.onReady({target:this})},10)}
 mute(){} playVideo(){if(this.mode==='error'){this.events.onError({data:150});return}if(this.mode==='blocked'){this.events.onAutoplayBlocked();return}this.state=1;this.events.onStateChange({data:1})}
 getPlayerState(){return this.state}
 getCurrentTime(){this.time+=this.mode==='stalled'?0:.6;return this.time}
 getDuration(){return 600}
 getVideoData(){return {video_id:this.mode==='wrong'?'AAAAAAAAAAA':this.id}}
 destroy(){this.destroyed=true}
}}; window.onYouTubeIframeAPIReady();`;
const server=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const dir=await mkdtemp(join(tmpdir(),'ktv-diag-test-'));
const chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,'--no-first-run','--no-default-browser-check','about:blank'],{stdio:'ignore'});
let ws;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<30;i++){try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break}catch{}await sleep(300)}
 assert(port);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const [resolve,reject,timer]=pending.get(x.id);clearTimeout(timer);pending.delete(x.id);x.error?reject(Error(JSON.stringify(x.error))):resolve(x.result)}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},8000);pending.set(id,[resolve,reject,timer]);ws.send(JSON.stringify({id,method,params}))});
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
 // No external requests: intercept both API and iframe.
 await cdp('Network.setBlockedURLs',{urls:['*youtube.com*','*googlevideo.com*']});
 const ev=async expression=>{const x=await cdp('Runtime.evaluate',{expression,returnByValue:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result.value};
 const wait=async(expression,ms=16000)=>{const end=Date.now()+ms;while(Date.now()<end){try{const v=await ev(expression);if(v)return v}catch{}await sleep(100)}throw Error('timeout '+expression)};
 async function fresh(mode){
  await cdp('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?test='+Date.now()});
  await wait("document.readyState==='complete'&&!!document.getElementById('start')");
  await ev("window.testMode="+JSON.stringify(mode)+";window.onYouTubeIframeAPIReady=function(){};"+mock);
  await ev("document.getElementById('extra').value='Zv5lIQPRCPY';document.getElementById('vpn').value='on'");
 }
 const getReport=()=>ev("JSON.parse(document.getElementById('report').value)");
 await fresh('playing');await ev("document.getElementById('start').click()");
 await wait("!document.getElementById('start').disabled&&document.getElementById('rows').children.length===4",20000);
 let r=await getReport();assert(r.complete);assert.equal(r.vpn_reported,'on');assert.equal(r.results.length,4);assert(r.results.every(x=>x.status==='playing'&&x.video_id_confirmed&&x.advance_seconds>=1.5&&x.duration_seconds===600));console.log('PASS complete queue, controls, exact ID, actual time and duration');
 await fresh('error');await ev("document.getElementById('start').click()");
 await wait("!document.getElementById('start').disabled&&document.getElementById('rows').children.length===4");
 r=await getReport();assert(r.results.every(x=>x.status==='player_error'&&x.error===150));assert(r.conclusion.includes('общая проблема'));console.log('PASS all-control error classification');
 await fresh('blocked');await ev("document.getElementById('start').click()");await wait("!document.getElementById('manual').hidden");
 await ev("document.getElementById('skip').click()");await wait("document.getElementById('rows').children.length===1");
 await ev("document.getElementById('stop').click()");await wait("!document.getElementById('start').disabled");r=await getReport();assert(!r.complete);assert.equal(r.results[0].status,'skipped');console.log('PASS manual autoplay prompt, skip and partial report');
 await fresh('wrong');await ev("document.getElementById('start').click()");await sleep(2600);assert.equal(await ev("document.getElementById('rows').children.length"),0);await ev("document.getElementById('stop').click()");r=await getReport();assert(!r.results[0].video_id_confirmed);console.log('PASS reject different video even while playing');
 await fresh('stalled');await ev("document.getElementById('start').click()");await sleep(2600);assert.equal(await ev("document.getElementById('rows').children.length"),0);await ev("document.getElementById('stop').click()");r=await getReport();assert.equal(r.results[0].advance_seconds,0);console.log('PASS reject stagnant time');
 await fresh('playing');await ev("document.getElementById('extra').value='invalid';document.getElementById('start').click()");assert.equal(await ev("document.getElementById('start').disabled"),false);assert.equal(await ev("window.mockPlayers||0"),0);console.log('PASS reject invalid ID');
 await fresh('playing');await ev("document.getElementById('start').click()");await wait("document.getElementById('rows').children.length===1");await ev("document.getElementById('stop').click();document.getElementById('start').click()");await wait("!document.getElementById('start').disabled&&document.getElementById('rows').children.length===4",22000);r=await getReport();assert.equal(r.results.length,4);assert(r.complete);console.log('PASS stop/restart does not mix queues');
 console.log('KIDSTV_DIAG_BROWSER_TESTS_OK 7');
}finally{ws?.close();chrome.kill();server.close();await sleep(300);await rm(dir,{recursive:true,force:true}).catch(()=>{})}
