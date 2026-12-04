/**
 * 景点筛选、排序与分页。
 *
 * 从 AttractionsView 的 setup 中抽出（约 110 行）：把"筛选条件"当成纯数据，
 * 用 `useAttractionFilters` 统一计算 `filteredAttractions` / 页头统计 / 结果概览条。
 * 视图只负责把 ref 绑到控件上。
 */
import { computed, ref, watch } from 'vue'
import { attractionCatalog, attractionRegions, attractionTypes } from '../data/attractionCatalog.js'

const ITEMS_PER_PAGE = 8

/**
 * @param {object} deps
 * @param {import('vue').Ref<Array>} deps.favorites 收藏 id 列表（字符串）
 * @param {{ replace: Function, fullPath?: string } | null} deps.router 路由实例（测试环境可能为空）
 * @param {{ query?: object } | null} deps.route 当前路由（测试环境可能为空）
 */
export function useAttractionFilters({ favorites, router, route }) {
  const searchQuery = ref('')
  const selectedRegion = ref('')
  const selectedType = ref('')
  const priceRange = ref('')
  const minRating = ref('all')
  const sortOption = ref('default')
  const viewMode = ref('grid')
  const onlyFavorites = ref(route?.query?.favorites === '1')
  const onlyFree = ref(false)
  const currentPage = ref(1)
  const filtersOpen = ref(false)

  // 挂载时用地址栏恢复筛选（SSR / 测试环境 route 可能为空）
  const query = route && route.query ? route.query : {}
  if (query.q) searchQuery.value = String(query.q)
  if (query.region) selectedRegion.value = decodeURIComponent(String(query.region))
  if (query.type) selectedType.value = decodeURIComponent(String(query.type))
  if (query.price) priceRange.value = String(query.price)
  if (query.rating) minRating.value = String(query.rating)
  if (query.sort) sortOption.value = String(query.sort)
  if (query.view && ['grid', 'list', 'map'].includes(String(query.view))) viewMode.value = String(query.view)

  const isFavorite = id => favorites.value.includes(String(id))

  /** 搜索结果（未分页，地图视图也用它）。 */
  const filteredAttractions = computed(() => {
    let result = [...attractionCatalog]

    if (searchQuery.value) {
      const keyword = searchQuery.value.toLowerCase()
      result = result.filter(item =>
        item.name.toLowerCase().includes(keyword) || item.location.toLowerCase().includes(keyword)
      )
    }
    if (selectedRegion.value) result = result.filter(item => item.region === selectedRegion.value)
    if (selectedType.value) result = result.filter(item => item.type === selectedType.value)
    if (onlyFavorites.value) result = result.filter(item => isFavorite(item.id))
    if (onlyFree.value) result = result.filter(item => Number(item.price) === 0)

    if (minRating.value === '4') result = result.filter(item => item.rating >= 4)
    else if (minRating.value === '4.5') result = result.filter(item => item.rating >= 4.5)

    if (priceRange.value) {
      switch (priceRange.value) {
        case 'free':
          result = result.filter(item => item.price === 0)
          break
        case '0-100':
          result = result.filter(item => item.price > 0 && item.price <= 100)
          break
        case '100-200':
          result = result.filter(item => item.price > 100 && item.price <= 200)
          break
        case '200-300':
          result = result.filter(item => item.price > 200 && item.price <= 300)
          break
        case '300+':
          result = result.filter(item => item.price > 300)
          break
      }
    }

    switch (sortOption.value) {
      case 'rating-desc':
        result.sort((a, b) => b.rating - a.rating)
        break
      case 'price-asc':
        result.sort((a, b) => a.price - b.price)
        break
      case 'price-desc':
        result.sort((a, b) => b.price - a.price)
        break
      case 'review-desc':
        result.sort((a, b) => b.reviewCount - a.reviewCount)
        break
      default:
        result.sort((a, b) => b.isHot - a.isHot || b.rating - a.rating)
    }

    return result
  })

  const paginatedAttractions = computed(() => {
    const start = (currentPage.value - 1) * ITEMS_PER_PAGE
    return filteredAttractions.value.slice(start, start + ITEMS_PER_PAGE)
  })

  const totalPages = computed(() => Math.ceil(filteredAttractions.value.length / ITEMS_PER_PAGE))
  const favoritesCount = computed(() => favorites.value.length)

  const filterCount = computed(() =>
    [selectedRegion.value, selectedType.value, priceRange.value, sortOption.value !== 'default',
      minRating.value !== 'all', onlyFavorites.value, onlyFree.value].filter(Boolean).length
  )

  const hasActiveFilters = computed(() => Boolean(
    searchQuery.value || selectedRegion.value || selectedType.value || priceRange.value ||
    sortOption.value !== 'default' || minRating.value !== 'all' || onlyFavorites.value || onlyFree.value
  ))

  // 结果概览条
  const resultFreeCount = computed(() => filteredAttractions.value.filter(item => Number(item.price) === 0).length)
  const resultMinPrice = computed(() => {
    const prices = filteredAttractions.value.filter(item => Number(item.price) > 0).map(item => Number(item.price))
    return prices.length ? Math.min(...prices) : null
  })
  const resultHotCount = computed(() => filteredAttractions.value.filter(item => item.isHot).length)
  const showResultBar = computed(() => !hasActiveFilters.value || filteredAttractions.value.length > 0)

  /** 把筛选/排序/视图写回地址栏（replace，不产生历史记录）。 */
  function syncUrl() {
    if (typeof window === 'undefined' || !router?.replace) return
    const next = {}
    if (searchQuery.value) next.q = searchQuery.value
    if (selectedRegion.value) next.region = encodeURIComponent(selectedRegion.value)
    if (selectedType.value) next.type = encodeURIComponent(selectedType.value)
    if (priceRange.value) next.price = priceRange.value
    if (minRating.value !== 'all') next.rating = minRating.value
    if (sortOption.value !== 'default') next.sort = sortOption.value
    if (viewMode.value !== 'grid') next.view = viewMode.value
    const currentPath = (route?.fullPath || '/').split('?')[0].split('#')[0]
    try {
      const pending = router.replace({ path: currentPath, query: next })
      if (pending && typeof pending.catch === 'function') pending.catch(() => {})
    } catch { /* 测试环境的 router 可能不是真实实例，忽略 */ }
  }

  // 任一筛选条件变化：回到第一页并同步地址栏
  watch([searchQuery, selectedRegion, selectedType, priceRange, minRating, sortOption, viewMode, onlyFavorites, onlyFree], () => {
    currentPage.value = 1
    syncUrl()
  })

  const searchAttractions = () => { currentPage.value = 1 }
  const prevPage = () => { if (currentPage.value > 1) currentPage.value-- }
  const nextPage = () => { if (currentPage.value < totalPages.value) currentPage.value++ }

  function clearFilters() {
    searchQuery.value = ''
    selectedRegion.value = ''
    selectedType.value = ''
    priceRange.value = ''
    minRating.value = 'all'
    sortOption.value = 'default'
    onlyFavorites.value = false
    onlyFree.value = false
    currentPage.value = 1
  }

  return {
    searchQuery,
    selectedRegion,
    selectedType,
    priceRange,
    minRating,
    sortOption,
    viewMode,
    onlyFavorites,
    onlyFree,
    currentPage,
    filtersOpen,
    regions: ref(attractionRegions),
    attractionTypes: ref(attractionTypes),
    isFavorite,
    filteredAttractions,
    paginatedAttractions,
    totalPages,
    favoritesCount,
    filterCount,
    hasActiveFilters,
    resultFreeCount,
    resultMinPrice,
    resultHotCount,
    showResultBar,
    syncUrl,
    searchAttractions,
    prevPage,
    nextPage,
    clearFilters
  }
}
