/**
 * 加入行程：把景点写成一天的行程草稿。
 *
 * 注意 `isInItinerary` 用标题包含判断而不是 id：行程保存的是用户可编辑的自由文本，
 * 没有稳定外键。这是当前数据模型的已知取舍，若要改成 id 关联需要先给行程加
 * sourceId 字段并做一次迁移，届时只需改本文件。
 */
import { computed, ref } from 'vue'
import itineraryService from '../../../services/itineraryService.js'
import { addCalendarDays, localDateString } from '../../../utils/date.js'

/**
 * @param {object} deps
 * @param {object} deps.travel travel store
 * @param {object} deps.auth auth store
 * @param {object} deps.feedback useFeedback() 返回值
 */
export function useAddToItinerary({ travel, auth, feedback }) {
  const itineraryVersion = ref(0)
  const showItineraryHint = ref(false)

  const itineraryTitles = computed(() => {
    const titles = []
    try { itineraryService.getAllItineraries().forEach(it => { if (it?.name) titles.push(String(it.name)) }) } catch { /* 忽略损坏快照 */ }
    try { travel.routes.forEach(route => { if (route?.title) titles.push(String(route.title)) }) } catch { /* 忽略 */ }
    itineraryVersion.value // 依赖：加入行程后强制刷新
    return titles
  })

  const isInItinerary = attraction => itineraryTitles.value.some(title => title.includes(attraction.name))

  function addToItinerary(attraction) {
    if (!attraction) return
    if (!auth.isAuthenticated) {
      feedback.info('请先登录后再加入行程')
      return
    }
    if (isInItinerary(attraction)) {
      feedback.info('该景点已在你的行程中')
      return
    }
    try {
      const startDate = localDateString()
      itineraryService.createItinerary({
        name: `我的行程 · ${attraction.name}`,
        destination: attraction.location || attraction.region || '目的地',
        startDate,
        endDate: startDate,
        budget: Number(attraction.price) || 0,
        days: [{
          date: addCalendarDays(startDate, 0),
          activities: [{
            time: '09:00',
            title: attraction.name,
            description: attraction.description ? attraction.description.slice(0, 60) : `前往${attraction.name}游玩`,
            type: attraction.type,
            priority: 1
          }]
        }]
      }, travel.ownerId)
      travel.refresh()
      itineraryVersion.value++
      showItineraryHint.value = true
      feedback.success(`已将「${attraction.name}」加入你的行程单`)
      setTimeout(() => { showItineraryHint.value = false }, 2500)
    } catch (error) {
      feedback.error(error.message || '加入行程失败')
    }
  }

  return { itineraryVersion, showItineraryHint, isInItinerary, addToItinerary }
}
