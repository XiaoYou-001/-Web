/**
 * 景点比较与"猜你喜欢"推荐。
 *
 * 规则（可单测的部分）在这里，视图只渲染卡片。比较上限 4 个是产品约束，
 * 提醒文案与其绑定，所以放在同一处而不是散落在模板的 @click 里。
 */
import { computed, ref } from 'vue'
import { attractionCatalog } from '../data/attractionCatalog.js'

/** 同时比较的景点上限（UI 提示与 disabled 状态都引用它）。 */
export const MAX_COMPARE = 4

/**
 * @param {object} deps
 * @param {object} deps.feedback useFeedback() 返回值（超限时提示）
 * @param {import('vue').Ref<object|null>} deps.selectedAttraction 当前详情中的景点
 */
export function useAttractionCompare({ feedback, selectedAttraction }) {
  const compareList = ref([])
  const showCompareModal = ref(false)
  const showRecommendations = ref(false)

  const compareAttractions = computed(() =>
    attractionCatalog.filter(item => compareList.value.includes(item.id))
  )

  function toggleCompare(id) {
    const index = compareList.value.indexOf(id)
    if (index === -1) {
      if (compareList.value.length < MAX_COMPARE) compareList.value.push(id)
      else feedback.warning(`最多只能比较${MAX_COMPARE}个景点`)
    } else {
      compareList.value.splice(index, 1)
    }
  }

  function removeFromCompare(id) {
    const index = compareList.value.indexOf(id)
    if (index !== -1) compareList.value.splice(index, 1)
  }

  /** 同类型 +3、同地区 +2、热门 +1，按得分与评分排序取前 4（不含自身）。 */
  const relatedAttractions = computed(() => {
    const current = selectedAttraction.value
    if (!current) return []
    return attractionCatalog
      .filter(item => item.id !== current.id)
      .map(item => {
        let score = 0
        if (item.type === current.type) score += 3
        if (item.region === current.region) score += 2
        if (item.isHot) score += 1
        return { item, score }
      })
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.item.rating - a.item.rating)
      .slice(0, 4)
      .map(entry => entry.item)
  })

  /** 推荐位：热门第一位 + 评分最高的两位，附上"为什么推荐"的理由。 */
  const recommendations = computed(() => {
    const hot = attractionCatalog.filter(item => item.isHot)
    const highRated = attractionCatalog.filter(item => item.rating >= 4.7).sort((a, b) => b.rating - a.rating)
    const fallbackImage = '/images/placeholder-landscape.svg'
    return [
      { source: hot[0], fallback: { id: 1, name: '故宫博物院', image: fallbackImage, rating: 4.8 }, reason: '热门景点，值得一游' },
      { source: highRated[0], fallback: { id: 2, name: '九寨沟', image: fallbackImage, rating: 4.9 }, reason: '评分最高，用户口碑极佳' },
      { source: highRated[1], fallback: { id: 3, name: '布达拉宫', image: fallbackImage, rating: 4.9 }, reason: '文化底蕴深厚，建筑宏伟' }
    ].map(({ source, fallback, reason }) => ({
      id: source?.id || fallback.id,
      name: source?.name || fallback.name,
      image: source?.image || fallback.image,
      rating: source?.rating || fallback.rating,
      reason
    })).filter(item => item.id)
  })

  return {
    compareList,
    showCompareModal,
    showRecommendations,
    compareAttractions,
    relatedAttractions,
    recommendations,
    toggleCompare,
    removeFromCompare
  }
}
