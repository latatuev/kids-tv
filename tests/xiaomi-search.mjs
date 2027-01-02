import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const loader=readFileSync('ydb-stage/index.html','utf8');
const fn=loader.slice(loader.indexOf('function showCatalogSearch()'),loader.indexOf('function closeCatalogSearch()'));
const browser=await ({chromium,webkit}[process.env.BROWSER]).launch();
try {
 const page=await browser.newPage({viewport:{width:960,height:250}});
 await page.setContent('<h1 id="pageTitle"></h1><main id="content"></main>');
 await page.addScriptTag({content:`
 const state={adultQuickProfiles:[],activeProfile:'ilyusha',children:[{name:'Соня',slug:'sonya'}],media:[1,2,3,4,5,6,7,8].map(id=>({id,title:'Крот '+id,meta:{child_scores:{sonya:8}}}))};
 function discardExternalKinoPubPending(){} function armAdultSession(){} function closeCatalogSearch(){} function setParentPoster(img){img.alt='постер'}
 Object.assign(state.media[7],{year:1984,source:{rutube_collection:{slug:'films'}},meta:{group_kind:'film_franchise'}});
 function formatCardDuration(){return '12 мин'} function audienceCatalog(){return {eligible:new Set([1,2]),memberCount:slug=>slug==='films'?2:0}}
 function renderAdultQuick(){} function makeCard(m){return {click:()=>document.body.dataset.play=m.id}}
 ${fn}
 showCatalogSearch();`});
 for(const letter of 'КРОТ')await page.getByRole('button',{name:letter,exact:true}).click();
 assert.equal(await page.locator('.hit img').count(),8);
 assert.equal(await page.locator('.hit.collection .collection-label').innerText(),'Подборка · 2 фильма');
 assert.equal(await page.locator('.hit.collection strong').innerText(),'Крот 8');
 assert.equal(await page.locator('.hit:not(.collection) .collection-label').count(),0);
 assert.equal(await page.locator('.hit').first().locator('.blocks i').count(),10);
 assert.equal(await page.locator('.hit').first().locator('.blocks .on').count(),8);
 const pad=await page.locator('.keypad').boundingBox(),hit=await page.locator('.hit').first().boundingBox();
 assert(hit.x>=pad.x+pad.width);
 const under=await page.locator('.hit').nth(4).boundingBox();
 assert(Math.abs(under.x-pad.x)<2 && under.y>=pad.y+pad.height-1);
 await page.getByRole('button',{name:'Найти',exact:true}).focus();
 await page.evaluate(()=>document.querySelector('#catalog-search').move('ArrowDown'));
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.id),'5');
 await page.evaluate(()=>document.querySelector('#catalog-search').move('ArrowUp'));
 assert(await page.getByRole('button',{name:'Найти',exact:true}).evaluate(el=>el===document.activeElement));
 assert(await page.locator('input').evaluate(el=>el.readOnly));
 await page.locator('input').press('Enter');
 assert(await page.locator('.hit').first().evaluate(e=>e===document.activeElement));
 await page.keyboard.press('Enter');
 assert.equal(await page.locator('body').getAttribute('data-play'),'1');
 assert.deepEqual(await page.evaluate(()=>state.adultQuickProfiles),[]);
 for(const profiles of [[],['sonya'],['sonya','leva']]){
   await page.evaluate(p=>{state.adultQuickProfiles=p;showCatalogSearch()},profiles);
   for(const letter of 'КРОТ')await page.getByRole('button',{name:letter,exact:true}).click();
   await page.locator('.hit').nth(1).click();
   assert.equal(await page.locator('body').getAttribute('data-play'),'2');
   assert.deepEqual(await page.evaluate(()=>state.adultQuickProfiles),profiles);
   assert.equal(await page.evaluate(()=>state.activeProfile),'ilyusha');
   await page.evaluate(()=>{
     state.localCollection={searchOrigin:collectionSearchOrigin({id:2})};
     document.querySelector('#content').replaceChildren();
     if(!backToCollectionSearch())throw Error('Missing collection return');
   });
   assert.equal(await page.locator('input').inputValue(),'КРОТ');
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset.id),'2');
   assert.deepEqual(await page.evaluate(()=>state.adultQuickProfiles),profiles);
   await page.evaluate(()=>{showCatalogSearch();document.querySelector('#catalog-search').restore('КРОТ',2)});
   await page.locator('.keypad button').first().focus();
   await page.waitForFunction(()=>document.activeElement?.dataset.id==='2');
   assert.equal(await page.locator('.hit[data-current]').getAttribute('data-id'),'2');
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('body').getAttribute('data-play'),'2');
   assert.equal(await page.locator('input').inputValue(),'КРОТ');
   assert(await page.locator('.hit').nth(1).evaluate(e=>e===document.activeElement));
 }
} finally { await browser.close(); }
