// Real browser UI contract with a controlled HTTP response; not a live model benchmark.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'
import { BASE, OUT, registerAndLogin } from './helpers.mjs'

const page = await launch({ port: 9249 })
try {
  await registerAndLogin(page, { phone: '135' + String(Date.now()).slice(-8) })
  await page.goto(BASE + '/routes')
  await page.waitFor("!!document.querySelector('.smart-itinerary-btn')")
  await page.click('.smart-itinerary-btn')
  await page.evaluate(`(() => {
    const root=document.querySelector('.itinerary-form');
    const select=root.querySelector('select');select.value='北京';select.dispatchEvent(new Event('change',{bubbles:true}));
    for(const input of root.querySelectorAll('input[type=date]')){input.value='2030-01-01';input.dispatchEvent(new Event('input',{bubbles:true}));}
    const numbers=root.querySelectorAll('input[type=number]');numbers[0].value='1';numbers[1].value='1000';for(const input of numbers)input.dispatchEvent(new Event('input',{bubbles:true}));
    const preference=root.querySelector('input[value=culture]');if(!preference.checked)preference.click();
    const original=window.fetch;window.__aiConflict=false;
    window.fetch=async (url,options)=>{
      if(!String(url).includes('/api/ai/itinerary'))return original(url,options);
      if(window.__aiConflict)return new Response(JSON.stringify({code:'PLAN_CONFLICT'}),{status:422,headers:{'Content-Type':'application/json'}});
      return new Response(JSON.stringify({days:[{date:'2030-01-01',activities:[{time:'09:00',title:'待核实的博物馆',description:'开放时间待确认',durationMinutes:60,travelMinutes:0,costCents:null,opensAt:null,closesAt:null}]}]}),{status:200,headers:{'Content-Type':'application/json'}});
    };
  })()`)
  await page.click('.generate-btn')
  await page.waitFor("document.querySelector('.generated-itinerary')?.innerText.includes('待核实的博物馆')")
  assert.ok(await page.evaluate("document.querySelector('.generated-itinerary [role=status]').innerText.includes('待确认')"))
  assert.ok(await page.evaluate("document.querySelector('.generated-itinerary [role=status]').innerText.includes('估算')"))
  await page.evaluate("document.querySelector('.generated-itinerary').scrollIntoView({block:'center'})")
  await page.screenshot(OUT + '/ai-constraints.png')
  await page.evaluate('window.__aiConflict=true')
  await page.click('.generate-btn')
  await page.waitFor("document.body.innerText.includes('行程仍有时间或预算冲突')")
  assert.equal(await page.evaluate("!!document.querySelector('.generated-itinerary')"), false)
  assert.deepEqual(await page.evaluate('window.__e2eErrors'), [])
  console.log('5/5 passed — controlled AI response, unknown facts and conflict feedback')
} finally { await page.close() }
