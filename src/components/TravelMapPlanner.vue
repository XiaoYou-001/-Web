<template>
  <details class="travel-map">
    <summary>真实地点与交通耗时</summary>
    <p>先逐项确认地点，再查询相邻两站的路线。查询结果来自高德，交通耗时会随路况变化。</p>
    <label>日期 <select v-model="dayIndex"><option v-for="(day,index) in route.days" :key="day.date" :value="index">{{ day.date }}</option></select></label>
    <label>交通方式 <select v-model="mode"><option value="walking">步行</option><option value="driving">驾车</option></select></label>
    <section class="route-optimizer" aria-label="当天路线优化">
      <h3>比较当天路线</h3>
      <p>保留首站，尊重固定预约与开放时间。将查询 {{ activities.length * (activities.length - 1) }} 条有方向的交通路线；当前支持2至12站，查询不会直接修改行程。</p>
      <button class="optimize-start" :disabled="busy || activities.length < 2 || activities.length > 12" @click="optimize">查询交通并比较方案</button>
      <button v-if="busy" @click="cancelOptimization">取消查询</button>
      <div v-if="preview" class="optimization-preview">
        <p>{{ preview.strategy === 'exact' ? '已比较全部站点顺序' : '候选优化方案，不保证全局最短' }} · 原顺序交通 {{ preview.originalTravelMinutes }} 分钟 → 方案交通 {{ preview.proposal.travelMinutes }} 分钟</p>
        <p>来源：高德地图 · {{ mode === 'walking' ? '步行' : '驾车' }} · 查询时间 {{ new Date(preview.checkedAt).toLocaleString() }}。交通会随路况变化，营业时间仍以你填写的信息为准。</p>
        <div class="optimization-table"><table><caption>应用前请核对活动顺序和时间</caption><thead><tr><th>新顺序</th><th>活动</th><th>原时间</th><th>方案时间</th></tr></thead><tbody>
          <tr v-for="(activity,index) in preview.proposed" :key="index"><td>{{ index + 1 }}</td><td>{{ activity.title }}</td><td>{{ preview.original[preview.proposal.order[index]].time }}</td><td>{{ activity.time }}{{ activity.timeLocked ? '（固定）' : '' }}</td></tr>
        </tbody></table></div>
        <p v-if="previewStale" role="alert">行程已变化，旧方案不能应用，请重新查询。</p>
        <button class="optimize-apply" :disabled="previewStale || busy" @click="applyOptimization">确认应用到草稿</button>
        <button @click="preview=null">放弃方案</button>
      </div>
      <button v-if="undoState" class="optimize-undo" @click="undoOptimization">撤销本次优化</button>
    </section>
    <article v-for="(activity,index) in activities" :key="index">
      <h4>{{ index+1 }}. {{ activity.title }}</h4>
      <p v-if="activity.place">已确认：{{ activity.place.name }} · {{ activity.place.address }}</p>
      <PlaceLookup :name="activity.title" :city="route.destinations?.[0] || route.destination || ''" @select="place => selectPlace(index,place)" />
      <button v-if="index < activities.length-1" :disabled="busy || !activity.place || !activities[index+1].place" @click="calculate(index)">计算到下一站</button>
      <p v-if="activity.travelEstimate">{{ activity.travelEstimate.mode === 'walking' ? '步行' : '驾车' }}约 {{ activity.travelEstimate.minutes }} 分钟 · {{ activity.travelEstimate.distanceMeters }} 米 · 查询时间 {{ new Date(activity.travelEstimate.checkedAt).toLocaleString() }}</p>
    </article>
    <p role="status">{{ message }}</p>
  </details>
</template>
<script setup>
import {ref,computed,watch,onBeforeUnmount} from 'vue'
import PlaceLookup from './PlaceLookup.vue'
import {planJourney,reconcileTravelEstimates} from '../services/mapPlaces.js'
import {prepareOptimization} from '../services/routeOptimization.js'
const props=defineProps({route:{type:Object,required:true}})
const dayIndex=ref(0),mode=ref('walking'),busy=ref(false),message=ref('')
const activities=computed(()=>props.route.days?.[dayIndex.value]?.activities||[])
const preview=ref(null),undoState=ref(null)
const signature=()=>JSON.stringify(activities.value)
const previewStale=computed(()=>preview.value && preview.value.signature!==signature())
watch(()=>JSON.stringify(props.route.days?.map(day=>day.activities?.map(a=>a.place?.location))),()=>reconcileTravelEstimates(props.route.days),{immediate:true,flush:'sync'})
let controller,disposed=false,optimizing=false
function cancelOptimization(){controller?.abort();busy.value=false;message.value='查询已取消，行程未修改。'}
async function optimize(){
 controller?.abort();const current=new AbortController();controller=current
 optimizing=true
 const original=JSON.parse(signature()),before=signature(),day=props.route.days?.[dayIndex.value],selectedMode=mode.value
 preview.value=null;busy.value=true;message.value='正在查询交通…'
 try{
  const result=await prepareOptimization(original,selectedMode,{signal:current.signal,onProgress:(done,total)=>{if(!current.signal.aborted)message.value=`已查询 ${done}/${total} 条交通路线`}})
  if(disposed||current.signal.aborted||day!==props.route.days?.[dayIndex.value]||before!==signature())return
  preview.value={...result,original,signature:before};message.value='方案已就绪，请检查时间和顺序后确认。'
 }catch(error){if(!disposed&&!current.signal.aborted)message.value=error.message}finally{if(controller===current){busy.value=false;optimizing=false}}
}
function applyOptimization(){
 if(!preview.value||previewStale.value)return
 if(Date.now()-Date.parse(preview.value.checkedAt)>600000){message.value='交通结果已超过10分钟，请重新查询。';preview.value=null;return}
 const before=preview.value.original
 replaceActivities(JSON.parse(JSON.stringify(preview.value.proposed)))
 undoState.value={before,after:signature()};preview.value=null;message.value='已应用到草稿，请保存旅行。也可以撤销本次优化。'
}
function undoOptimization(){
 if(!undoState.value)return
 if(signature()!==undoState.value.after){message.value='优化后又有修改，不能直接撤销覆盖；请使用旅行工作台的修改历史。';return}
 replaceActivities(undoState.value.before);undoState.value=null;message.value='已恢复优化前的顺序和时间。'
}
// The workbench owns a shared editable draft, as with place and duration edits.
function replaceActivities(items){const day=props.route.days[dayIndex.value];day.activities=items}
watch(()=>signature(),()=>{if(busy.value&&optimizing){controller?.abort();busy.value=false;message.value='行程已变化，查询已取消，请重新比较。'}})
function invalidate(activity){if(activity){activity.travelMinutes=null;delete activity.travelEstimate}}
function selectPlace(index,place){controller?.abort();busy.value=false;const activity=activities.value[index];if(!activity)return;activity.place=place;invalidate(activity);invalidate(activities.value[index-1])}
async function calculate(index){
 optimizing=false
 controller?.abort();const current=new AbortController();controller=current
 const activity=activities.value[index],next=activities.value[index+1],day=dayIndex.value
 if(!activity?.place||!next?.place)return
 const signature=JSON.stringify([activity.place.location,next.place.location]),selectedMode=mode.value
 busy.value=true;message.value=''
 try{
  const result=await planJourney(activity.place.location,next.place.location,selectedMode,{signal:current.signal})
  if(disposed||current.signal.aborted||day!==dayIndex.value||activity!==activities.value[index]||next!==activities.value[index+1]||signature!==JSON.stringify([activity.place.location,next.place.location]))return
  activity.travelMinutes=result.minutes;activity.travelEstimate=result;message.value='真实交通耗时已写入当天安排，请检查时间冲突并保存。'
 }catch(e){if(!disposed&&!current.signal.aborted)message.value=e.message}finally{if(controller===current)busy.value=false}
}
watch([dayIndex,mode,()=>props.route],()=>{controller?.abort();busy.value=false;message.value='';preview.value=null;undoState.value=null})
onBeforeUnmount(()=>{disposed=true;controller?.abort()})
</script>
<style scoped>.travel-map{border:1px solid #ccddeb;padding:16px;border-radius:10px;margin:12px 0;min-width:0}.travel-map label{margin-right:12px}.travel-map select,.travel-map button{padding:8px;min-height:44px}.travel-map button{margin:4px}summary{cursor:pointer}article{border-top:1px solid #e2ded0;margin-top:12px}.route-optimizer{margin:16px 0;padding:12px;border:1px solid #ccddeb;border-radius:8px}.optimization-table{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd}caption{padding:8px;text-align:left}</style>
