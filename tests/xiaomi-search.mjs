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
 const state={adultQuickProfiles:[],activeProfile:'ilyusha',children:[{name:'РЎРѕРЅСЏ',slug:'sonya'}],media:[1,2].map(id=>({id,title:'РљСЂРѕС‚ '+id,meta:{child_scores:{sonya:8}}}))};
 function armAdultSession(){} function closeCatalogSearch(){} function setParentPoster(img){img.alt='РїРѕСЃС‚РµСЂ'}
 function formatCardDuration(){return '12 РјРёРЅ'} function audienceCatalog(){return {eligible:new Set([1,2])}}
 function renderAdultQuick(){} function makeCard(m){return {click:()=>document.body.dataset.play=m.id}}
 ${fn}
 showCatalogSearch();`});
 await page.locator('input').fill('РєСЂРѕС‚');
 assert.equal(await page.locator('.hit img').count(),2);
 assert.equal(await page.locator('.hit').first().locator('.blocks i').count(),10);
 assert.equal(await page.locator('.hit').first().locator('.blocks .on').count(),8);
 assert((await page.locator('.hit').nth(1).boundingBox()).y<150);
 await page.locator('input').press('Enter');
 assert(await page.locator('.hit').first().evaluate(e=>e===document.activeElement));
 await page.keyboard.press('Enter');
 assert.equal(await page.locator('body').getAttribute('data-play'),'1');
 assert.deepEqual(await page.evaluate(()=>state.adultQuickProfiles),[]);
 for(const profiles of [['sonya'],['sonya','leva']]){
   await page.evaluate(p=>{state.adultQuickProfiles=p;showCatalogSearch()},profiles);
   await page.locator('input').fill('крот');
   await page.locator('.hit').nth(1).click();
   assert.equal(await page.locator('body').getAttribute('data-play'),'2');
   assert.deepEqual(await page.evaluate(()=>state.adultQuickProfiles),profiles);
   assert.equal(await page.evaluate(()=>state.activeProfile),'ilyusha');
 }
} finally { await browser.close(); }
