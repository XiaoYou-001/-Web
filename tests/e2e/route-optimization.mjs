import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'
import { registerAndLogin, createTravel, openTravel, clickText, OUT } from './helpers.mjs'
const page = await launch({ port: 9251 })
let passed = 0
const check = (name, value, expected) => { assert.deepEqual(value, expected, name); passed++; console.log('PASS', name) }
const titles = () => page.evaluate("[...document.querySelectorAll('.travel-map article h4')].map(el=>el.textContent.replace(/^\\d+\\. /,''))")
try {
  await registerAndLogin(page, { phone: '134' + String(Date.now()).slice(-8) })
  const id = await createTravel(page, { title: '路线优化验收', startDate: '2031-01-14', endDate: '2031-01-14' })
  await page.evaluate(`(() => {
    const key='travel_data:v1:'+encodeURIComponent(JSON.parse(localStorage.currentUser).id),data=JSON.parse(localStorage.getItem(key));
    data.routes.find(route=>String(route.id)===${JSON.stringify(id)}).days=[{date:'2031-01-14',activities:Array.from({length:4},(_,i)=>({id:'stop-'+i,title:'站点'+i,time:'09:00',durationMinutes:10,place:{name:'地点'+i,location:[116+i/100,39],coordinateSystem:'GCJ-02'}}))}];
    localStorage.setItem(key,JSON.stringify(data));
  })()`)
  await openTravel(page, id)
  await page.evaluate(`window.AMap={Map:function(){},Marker:function(){},Walking:class{search(from,to,done){const matrix=[[0,9,2,8],[9,0,3,1],[2,3,0,7],[8,1,7,0]];setTimeout(()=>done('complete',{routes:[{time:matrix[Math.round((from[0]-116)*100)][Math.round((to[0]-116)*100)]*60,distance:100}]}),50)}}}`)
  await page.click('.travel-map summary')
  await page.click('.optimize-start')
  await page.waitFor("!!document.querySelector('.optimization-preview')")
  check('查询和预览不修改行程', await titles(), ['站点0','站点1','站点2','站点3'])
  check('预览展示交通差异与来源', await page.evaluate("/19 分钟 → 方案交通 6 分钟/.test(document.querySelector('.optimization-preview').innerText) && document.querySelector('.optimization-preview').innerText.includes('高德地图')"), true)
  await page.fill('.row-time input', '09:05')
  await page.waitFor("document.querySelector('.optimize-apply').disabled")
  check('编辑后旧方案不可应用', await page.evaluate("document.querySelector('.optimization-preview').innerText.includes('行程已变化')"), true)
  await page.click('.optimize-start'); await page.waitFor("!!document.querySelector('.optimize-apply') && !document.querySelector('.optimize-apply').disabled")
  await page.click('.optimize-apply')
  check('确认后改变活动顺序', await titles(), ['站点0','站点2','站点1','站点3'])
  await page.click('.optimize-undo')
  check('撤销恢复原顺序', await titles(), ['站点0','站点1','站点2','站点3'])
  await page.click('.optimize-start'); await page.waitFor("!!document.querySelector('.optimize-apply')")
  await page.click('.optimize-apply')
  await clickText(page, '.btn-primary', '保存修改')
  await page.waitFor('document.querySelector(".workbench > p").innerText.includes("旅行已保存")')
  await openTravel(page, id)
  check('保存刷新后保留优化顺序', await titles(), ['站点0','站点2','站点1','站点3'])
  await page.click('.travel-map summary')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  check('手机页面无横向溢出', await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'), true)
  await page.evaluate("document.querySelector('.route-optimizer').scrollIntoView({block:'center'})")
  await page.screenshot(OUT + '/route-optimization-390.png')
  check('没有页面脚本错误', await page.evaluate('window.__e2eErrors'), [])
  console.log(`${passed}/${passed} passed`)
} finally { await page.close() }
