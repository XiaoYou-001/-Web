/**
 * 酒店列表：搜索参数、筛选、排序与分页。
 *
 * 视图只渲染，状态与规则都在这里。搜索走「高德 POI 优先、模拟数据兜底」的两段式：
 * 先同步用本地数据出结果（用户立刻看到东西），POI 回来后覆盖；
 * POI 失败时不动已渲染的结果，避免列表被清空。
 */
import { computed, ref } from 'vue'
import { searchPlaces } from '../../../services/mapPlaces.js'
import { mockHotelData } from '../data/hotelShowcase.js'

const ITEMS_PER_PAGE = 8

/** 默认搜索参数：入住/离店在挂载时按当天填入。 */
function emptySearchParam() {
  return {
    location: '',
    checkIn: '',
    checkOut: '',
    priceMin: '',
    priceMax: '',
    starLevel: '',
    facilities: []
  }
}

/**
 * @param {object} [deps]
 * @param {Function} [deps.searchPlacesImpl] POI 搜索实现（测试注入，默认走真实服务）
 */
export function useHotelSearch({ searchPlacesImpl = searchPlaces } = {}) {
  const searchParam = ref(emptySearchParam())
  const hotelList = ref([...mockHotelData])
  const sortBy = ref('recommended')
  const currentPage = ref(1)
  const activeTab = ref('目的地')
  const showLocationSuggestions = ref(false)
  const showAdvancedFilters = ref(false)

  const totalPages = computed(() => Math.ceil(hotelList.value.length / ITEMS_PER_PAGE))

  // 先排序再截取当前页；搜索后保留用户选择的排序方式
  const sortedHotels = computed(() => {
    const hotels = [...hotelList.value]
    switch (sortBy.value) {
      case 'price-asc': return hotels.sort((a, b) => a.price - b.price)
      case 'price-desc': return hotels.sort((a, b) => b.price - a.price)
      default: return hotels.sort((a, b) => b.rating - a.rating)
    }
  })

  const paginatedHotels = computed(() => {
    const start = (currentPage.value - 1) * ITEMS_PER_PAGE
    return sortedHotels.value.slice(start, start + ITEMS_PER_PAGE)
  })

  // 页码窗口：以当前页为中心最多 5 个页码
  const visiblePages = computed(() => {
    const start = Math.max(1, currentPage.value - 2)
    const end = Math.min(totalPages.value, start + 4)
    const pages = []
    for (let page = start; page <= end; page++) pages.push(page)
    return pages
  })

  const activeFilterCount = computed(() => {
    const param = searchParam.value
    let count = 0
    if (param.location) count++
    if (param.checkIn && param.checkOut) count++
    if (param.starLevel) count++
    if (param.facilities.length > 0) count++
    return count
  })

  /** 把候选酒店套上当前的筛选条件写入列表，并回到第一页。 */
  function applyFilters(candidates) {
    let filtered = candidates.length > 0 ? candidates : [...mockHotelData]
    const location = searchParam.value.location?.trim()
    if (!candidates.length && location) {
      filtered = filtered.filter(hotel => hotel.location.includes(location) || hotel.name.includes(location))
    }
    if (searchParam.value.priceMin || searchParam.value.priceMax) {
      const min = parseInt(searchParam.value.priceMin) || 0
      const max = parseInt(searchParam.value.priceMax) || Infinity
      filtered = filtered.filter(hotel => hotel.price >= min && hotel.price <= max)
    }
    if (searchParam.value.starLevel) {
      // starLevel 来自 <select>，可能是字符串 '5'；这里按数值比较更稳妥。
      const starLevel = Number(searchParam.value.starLevel)
      filtered = filtered.filter(hotel => Number(hotel.starLevel) === starLevel)
    }
    if (searchParam.value.facilities.length > 0) {
      filtered = filtered.filter(hotel => searchParam.value.facilities.every(item => hotel.facilities.includes(item)))
    }
    hotelList.value = filtered
    currentPage.value = 1
  }

  /** POI 结果转成与本地数据同构的酒店对象。 */
  function poiToHotels(results, location) {
    return results.map((place, index) => ({
      id: `poi-${index}`,
      name: place.name,
      location: place.address || location,
      image: `/images/web/hotel-${(index % 8) + 1}.jpg`,
      images: [`/images/web/hotel-${(index % 8) + 1}.jpg`],
      starLevel: 4,
      rating: 4.3,
      price: 480 + (index * 120) % 800,
      originalPrice: 680 + (index * 160) % 1000,
      discount: 20 + (index * 3) % 20,
      facilities: ['免费wifi', '停车场', '餐厅'],
      description: place.address || `${location}酒店`,
      desc: place.address || `${location}酒店`,
      reviews: 100 + (index * 23) % 500,
      _poi: true
    }))
  }

  /** 搜索酒店。返回 Promise 便于测试等待 POI 覆盖完成（失败时静默保留本地结果）。 */
  function searchHotels() {
    const location = searchParam.value.location?.trim()
    if (!location) {
      applyFilters([])
      return Promise.resolve()
    }
    applyFilters([])
    return Promise.resolve(searchPlacesImpl('酒店', location, { signal: new AbortController().signal }))
      .then(results => { applyFilters(poiToHotels(results, location)) })
      .catch(() => { /* POI 失败：保留已渲染的模拟数据结果 */ })
  }

  /** 排序变化后回到第一页。 */
  function sortHotels() {
    currentPage.value = 1
  }

  function selectLocation(location) {
    searchParam.value.location = location
    showLocationSuggestions.value = false
  }

  function toggleFacility(facility) {
    const index = searchParam.value.facilities.indexOf(facility)
    if (index === -1) searchParam.value.facilities.push(facility)
    else searchParam.value.facilities.splice(index, 1)
  }

  /** 清空全部筛选（不重设日期，日期由调用方按当天补齐）。 */
  function clearSearchFilters() {
    searchParam.value.location = ''
    searchParam.value.priceMin = ''
    searchParam.value.priceMax = ''
    searchParam.value.starLevel = ''
    searchParam.value.facilities = []
  }

  return {
    searchParam,
    hotelList,
    sortBy,
    currentPage,
    activeTab,
    showLocationSuggestions,
    showAdvancedFilters,
    totalPages,
    sortedHotels,
    paginatedHotels,
    visiblePages,
    activeFilterCount,
    searchHotels,
    sortHotels,
    selectLocation,
    toggleFacility,
    clearSearchFilters
  }
}
