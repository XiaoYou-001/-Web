import { launch } from '../../tests/e2e/cdp.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

const page = await launch({ port: 9250 })
try {
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:5173')
  const result = await page.evaluate(`(async()=>{
    const {searchPlaces,planJourney}=await import('/src/services/mapPlaces.js');
    try {
      const a=await searchPlaces('故宫博物院','北京'),b=await searchPlaces('景山公园','北京');
      if(!a[0]||!b[0])return {ok:false,stage:'places'};
      const journey=await planJourney(a[0].location,b[0].location,'walking');
      return {ok:true,origin:a[0],destination:b[0],journey};
    }catch(error){return {ok:false,stage:'sdk-or-provider',message:error.message}}
  })()`)
  await mkdir('logs/reliability', { recursive: true })
  await writeFile('logs/reliability/live-map.json', JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2))
  console.log(JSON.stringify(result))
} finally { await page.close() }
