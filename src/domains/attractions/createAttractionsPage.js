/**
 * attractions 域的页面状态装配。
 *
 * 与 hotels 域同构：视图只渲染，规则活在域内的 composables 里。
 * 这里不 import 其它业务域；价格提醒的通用内核由调用方（视图）注入，
 * 注入的实现来自 `src/domains/hotels/utils/priceAlertControls.js` 的再导出口，
 * 但工厂函数本身不含任何域语义，所以两边都不算跨域引用（见 ARCHITECTURE.md）。
 */
import { computed, ref, onBeforeUnmount, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useTravelStore } from '../../stores/travel.js'
import { useAuthStore } from '../../stores/auth.js'
import { useFeedback } from '../../composables/useFeedback.js'
import { useAttractionMap } from '../../composables/useAttractionMap.js'
import { localDateString } from '../../utils/date.js'
import { placeSearchLink } from '../../services/mapPlaces.js'
import { attractionCatalog } from './data/attractionCatalog.js'
import { useAttractionCompare } from './composables/useAttractionCompare.js'
import { useAttractionFilters } from './composables/useAttractionFilters.js'
import { useAttractionPriceAlerts } from './composables/useAttractionPriceAlerts.js'
import { useAddToItinerary } from './composables/useAddToItinerary.js'

/**
 * @param {object} [deps]
 * @param {object} [deps.router] vue-router 实例（为空时 URL 同步与跳转降级为无操作）
 * @param {object} [deps.route] 当前路由（为空时按默认筛选启动）
 * @param {Function} deps.createPriceAlertControls 价格提醒通用内核工厂（由组合根注入）
 */
export function createAttractionsPage({ router = null, route = null, createPriceAlertControls } = {}) {
  const feedback = useFeedback()
  const travel = useTravelStore()
  const auth = useAuthStore()
  const { attractionFavorites: favorites } = storeToRefs(travel)

  const filters = useAttractionFilters({ favorites, router, route })
  const selectedAttraction = ref(null)
  const selectedImage = ref('')
  const compare = useAttractionCompare({ feedback, selectedAttraction })
  const itinerary = useAddToItinerary({ travel, auth, feedback })
  const priceAlerts = useAttractionPriceAlerts({ createPriceAlertControls, travel, auth, feedback })

  const searchField = ref(null)

  function clearKeyword() {
    filters.searchQuery.value = ''
    filters.currentPage.value = 1
    searchField.value?.focus()
  }

  function showAttractionDetail(attraction) {
    selectedAttraction.value = attraction
    selectedImage.value = attraction.image
    itinerary.showItineraryHint.value = false
  }

  function closeModal() {
    selectedAttraction.value = null
  }

  function toggleFavorite(id) {
    try {
      travel.toggleFavorite('attractions', id)
    } catch (error) {
      feedback.error(error.message)
    }
  }

  /** 创建演示门票订单（未登录只提示，不建单）。 */
  function bookAttraction(id) {
    const attraction = attractionCatalog.find(item => String(item.id) === String(id))
    if (!attraction) {
      feedback.error('未找到该景点，请刷新后重试')
      return
    }
    if (!auth.isAuthenticated) {
      feedback.info('请先登录后再预订，未创建真实订单。')
      return
    }
    const price = Number(attraction.price) || 0
    try {
      travel.createOrder({
        type: 'attraction',
        name: `${attraction.name}门票（成人票）`,
        location: attraction.location || attraction.region || '',
        image: attraction.image || '',
        bookingDate: localDateString(),
        quantity: 1,
        unitPrice: price,
        totalPrice: price,
        status: 'pending'
      })
      feedback.success('演示景区订单已创建，请在个人中心「我的订单」中完成演示支付。')
    } catch (error) {
      feedback.error(error.message || '订单创建失败')
    }
  }

  async function shareAttraction(attraction) {
    try {
      if (navigator.share) {
        await navigator.share({
          title: attraction.name,
          text: attraction.description,
          url: typeof window !== 'undefined' ? window.location.href : ''
        })
      } else {
        const shareText = `${attraction.name} - ${attraction.description}`
        if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
        await navigator.clipboard.writeText(shareText)
        feedback.success('景点信息已复制到剪贴板！')
      }
    } catch (error) {
      if (error.name !== 'AbortError') feedback.error('分享失败，请检查浏览器权限后重试。')
    }
  }

  // ===== 地图联动 =====
  // 移动端或慢网/省流量时默认收起底图，避免首屏就加载地图 SDK
  const mapFocusId = ref(null)
  const connection = globalThis.navigator?.connection
  const deferMap = globalThis.window?.matchMedia?.('(max-width: 768px)').matches
    || connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)
  const baseMapOpen = ref(!deferMap)
  const mapLookupName = ref('')
  const mapPlace = ref(null)

  function selectMapPlace(place) {
    mapPlace.value = { ...place, coordinates: place.location }
    mapFocusId.value = place.id
  }

  const mapItems = computed(() => [...filters.filteredAttractions.value, ...(mapPlace.value ? [mapPlace.value] : [])])

  function showOnMap(attraction) {
    mapLookupName.value = attraction.name
    mapPlace.value = null
    mapFocusId.value = attraction.id
    filters.viewMode.value = 'map'
  }

  const { mapContainer, mapLoading, mapError, retryMap } = useAttractionMap({
    viewMode: filters.viewMode,
    items: mapItems,
    onSelect: item => { if (item !== mapPlace.value) showAttractionDetail(item) },
    focusId: mapFocusId
  })

  // Esc 关闭任意已打开的模态框；照片浏览层（pswp）打开时让位给它
  function handleModalKeydown(event) {
    if (event.key !== 'Escape' || document.querySelector('.pswp')) return
    if (selectedAttraction.value) { closeModal(); return }
    if (compare.showCompareModal.value) { compare.showCompareModal.value = false; return }
    if (priceAlerts.showDealsModal.value) { priceAlerts.showDealsModal.value = false; return }
  }

  onMounted(() => {
    priceAlerts.loadDealAlerts()
    if (typeof window !== 'undefined') window.addEventListener('keydown', handleModalKeydown)
  })

  onBeforeUnmount(() => {
    if (typeof window !== 'undefined') window.removeEventListener('keydown', handleModalKeydown)
  })

  return {
    travel,
    searchField,
    clearKeyword,
    // 筛选与列表
    ...filters,
    // 地图视图用未分页结果，列表/网格用分页结果
    filteredAttractions: computed(() => filters.viewMode.value === 'map'
      ? filters.filteredAttractions.value
      : filters.paginatedAttractions.value),
    // 详情弹窗
    selectedAttraction,
    selectedImage,
    favorites,
    showAttractionDetail,
    closeModal,
    toggleFavorite,
    bookAttraction,
    shareAttraction,
    // 比较 / 推荐
    ...compare,
    // 加入行程
    ...itinerary,
    // 价格提醒
    ...priceAlerts,
    // 地图
    mapFocusId,
    mapLookupName,
    selectMapPlace,
    baseMapOpen,
    mapContainer,
    mapLoading,
    mapError,
    retryMap,
    placeSearchLink,
    showOnMap
  }
}
