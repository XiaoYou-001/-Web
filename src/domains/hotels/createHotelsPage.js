/**
 * hotels 域的组合根：把域内实现与跨层依赖（store / feedback / 服务）装配成一个
 * 「页面状态对象」，供 `views/HotelsView.vue` 与其它入口共用。
 *
 * 视图里不再出现业务规则，只剩渲染与事件绑定；域的公开出口 `index.js` 只导出本文件，
 * 内部 composables 可自由重构而不会波及视图。
 */
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { addCalendarDays, localDateString } from '../../utils/date.js'
import { useTravelStore } from '../../stores/travel.js'
import { useAuthStore } from '../../stores/auth.js'
import { useFeedback } from '../../composables/useFeedback.js'
import alertsService from '../../services/alertsService.js'
import { hotelCatalog } from './data/hotelCatalog.js'
import { facilityIcons, facilityList, featuredHotelsData, featuredKeywordMap, locationSuggestions, mockReviewData, searchTabs } from './data/hotelShowcase.js'
import { createPriceAlertControls } from './composables/priceAlertControls.js'
import { useHotelBooking } from './composables/useHotelBooking.js'
import { useHotelSearch } from './composables/useHotelSearch.js'
import { countAlertsFor } from './utils/booking.js'

/**
 * @param {object} [deps] 测试注入点
 * @param {object} [deps.router] vue-router 实例；为空时深链与跳转降级为无操作
 * @param {object} [deps.tripContext] 行程上下文（来自 useTravelContext），用于预填搜索
 * @param {Function} [deps.searchPlacesImpl] POI 搜索实现
 */
export function createHotelsPage({ router = null, tripContext = null, searchPlacesImpl } = {}) {
  const feedback = useFeedback()
  const auth = useAuthStore()
  const travel = useTravelStore()
  const { hotelFavorites: favoriteHotels } = storeToRefs(travel)

  const search = useHotelSearch(searchPlacesImpl ? { searchPlacesImpl } : {})
  const booking = useHotelBooking()

  // 精选评价：用户新提交的评价排在前面，只展示前 3 条
  const reviewList = ref([...mockReviewData])
  const newReview = ref({ text: '', rating: 3 })
  const featuredReviews = computed(() => reviewList.value.slice(0, 3))
  const featuredHotels = ref(featuredHotelsData)

  const selectedHotel = ref(null)
  const isModalOpen = ref(false)
  const showDealsModal = ref(false)
  let today = localDateString()

  const priceAlerts = createPriceAlertControls({ type: 'hotel', travel, auth, feedback, alerts: alertsService })
  const hotelPriceSubscriptions = computed(() => travel.subscriptions.filter(sub => sub.type === 'hotel'))
  const hotelDeals = computed(() => alertsService.filterDeals({ type: 'hotel' }))
  const hotelAlerts = computed(() => travel.alerts.filter(alert => alert.type === 'hotel'))
  /** 订阅目标价取挂牌价的 85%（酒店折扣力度通常更大）。 */
  const subscribeHotelPrice = hotel => priceAlerts.subscribe(hotel, 85)

  const isFavorite = hotel => favoriteHotels.value.includes(String(typeof hotel === 'object' ? hotel.id : hotel))

  function toggleFavorite(hotel) {
    try {
      travel.toggleFavorite('hotels', typeof hotel === 'object' ? hotel.id : hotel)
    } catch (error) {
      feedback.error(error.message)
    }
  }

  function showHotelDetails(hotel) {
    selectedHotel.value = hotel
    isModalOpen.value = true
  }

  function closeModal() {
    selectedHotel.value = null
    isModalOpen.value = false
  }

  /** 跳转个人中心「我的订单」查看最新待支付订单。 */
  function goToOrders() {
    router?.push?.({ path: '/profile', query: { tab: 'orders', otype: 'hotels', status: 'pending' } })
  }

  /** 直接下单（不经预订弹窗）：用于「快速预订」等快捷入口。 */
  function bookHotel(hotel) {
    if (!auth.isAuthenticated) {
      feedback.info('请先登录后再预订，未创建真实订单。')
      return
    }
    const pricePerNight = Number(hotel.price) || 0
    const param = search.searchParam.value
    const checkIn = typeof param.checkIn === 'string' && param.checkIn ? param.checkIn : localDateString()
    const checkOut = typeof param.checkOut === 'string' && param.checkOut ? param.checkOut : addCalendarDays(localDateString(), 1)
    try {
      travel.createOrder({
        type: 'hotel',
        name: hotel.name,
        location: hotel.location || '',
        image: hotel.image || hotel.images?.[0] || '',
        bookingDate: localDateString(),
        checkIn,
        checkOut,
        quantity: 1,
        unitPrice: pricePerNight,
        totalPrice: pricePerNight,
        status: 'pending'
      })
      feedback.success('演示酒店订单已创建，请在个人中心「我的订单」中完成演示支付。')
      if (isModalOpen.value) closeModal()
    } catch (error) {
      feedback.error(error.message || '订单创建失败')
    }
  }

  /**
   * 打开预订弹窗：未登录只提示不下单。
   * 日期预填搜索栏里的入住/离店；离店早于入住时回退成「入住 + 1 晚」。
   */
  function openBooking(hotel) {
    if (!auth.isAuthenticated) {
      feedback.info('请先登录后再预订，未创建真实订单。')
      return
    }
    const param = search.searchParam.value
    const checkIn = typeof param.checkIn === 'string' && param.checkIn ? param.checkIn : localDateString()
    const checkOut = typeof param.checkOut === 'string' && param.checkOut ? param.checkOut : null
    const persons = tripContext?.value?.persons
    booking.openBooking(hotel, {
      checkIn,
      checkOut,
      guests: Number.isInteger(persons) ? persons : 2
    })
    if (selectedHotel.value) closeModal()
  }

  /** 确认预订：带房型/房晚/人数创建待支付订单。 */
  function confirmBooking() {
    const hotel = booking.bookingHotel.value
    if (!hotel) return
    if (!booking.bookingCheckIn.value || !booking.bookingCheckOut.value || booking.bookingNights.value < 1) {
      feedback.error('请选择有效的入住和离店日期')
      return
    }
    const pricePerNight = booking.roomTypePrice(hotel, booking.bookingRoomType.value)
    try {
      travel.createOrder({
        type: 'hotel',
        name: `${hotel.name}（${booking.bookingRoomType.value}）`,
        location: hotel.location || '',
        image: hotel.image || hotel.images?.[0] || '',
        bookingDate: localDateString(),
        checkIn: booking.bookingCheckIn.value,
        checkOut: booking.bookingCheckOut.value,
        quantity: booking.bookingRooms.value,
        unitPrice: pricePerNight,
        totalPrice: booking.bookingTotal.value,
        nights: booking.bookingNights.value,
        guests: booking.bookingGuests.value,
        cancelPolicy: booking.bookingPolicy.value,
        status: 'pending'
      })
      const summary = `${hotel.name}，共 ${booking.bookingNights.value} 晚 ${booking.bookingRooms.value} 间，待支付 ¥${booking.bookingTotal.value}。`
      booking.closeBooking()
      closeModal()
      feedback.success(`已创建预订：${summary}`, { actionLabel: '去查看订单', onAction: () => goToOrders() })
    } catch (error) {
      feedback.error(error.message || '订单创建失败')
    }
  }

  /** 添加本页演示评价（刷新后不保留，与旧行为一致）。 */
  function addReview() {
    if (!newReview.value.text.trim()) {
      feedback.error('请填写评价内容')
      return
    }
    reviewList.value.unshift({
      id: Date.now(),
      user: { name: '匿名用户', avatar: '/default-avatar.svg' },
      text: newReview.value.text,
      rating: newReview.value.rating,
      createTime: new Date().toLocaleDateString(),
      hotel: '当前酒店'
    })
    newReview.value.text = ''
    newReview.value.rating = 3
    feedback.success('评价已添加到本页演示，刷新后不保留。')
  }

  /** 清除全部筛选并恢复默认日期。 */
  function resetFilters() {
    search.clearSearchFilters()
    today = localDateString()
    search.searchParam.value.checkIn = today
    search.searchParam.value.checkOut = addCalendarDays(today, 1)
    search.searchHotels()
    feedback.info('已清除全部筛选条件')
  }

  /** 「探索更多」：复位筛选后按场景关键词收窄列表，再滚动到结果区。 */
  function scrollToHotels(featured) {
    search.clearSearchFilters()
    search.searchHotels()
    if (featured?.title) {
      const keywords = featuredKeywordMap[featured.title] || []
      if (keywords.length) {
        const filtered = search.hotelList.value.filter(hotel =>
          keywords.some(keyword => (hotel.name || '').includes(keyword) || (hotel.facilities || []).join('').includes(keyword))
        )
        if (filtered.length) search.hotelList.value = filtered
      }
    }
    const target = globalThis.document?.getElementById('hotel-results')
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function scrollToSearch() {
    const target = globalThis.document?.querySelector('.smart-search-container')
    if (target) target.scrollIntoView({ behavior: 'smooth' })
  }

  /**
   * 挂载：按当天补齐日期，若有行程上下文则预填目的地与日期；
   * 支持 `/hotels?book=<id>` 深链直接打开展示。
   */
  function initialize() {
    const todayDate = localDateString()
    search.searchParam.value.checkIn = todayDate
    search.searchParam.value.checkOut = addCalendarDays(todayDate, 1)
    const trip = tripContext?.value
    if (trip) {
      const param = search.searchParam.value
      param.location = trip.destinations?.[0] || trip.destination || ''
      param.checkIn = trip.startDate
      param.checkOut = trip.endDate > trip.startDate ? trip.endDate : addCalendarDays(trip.startDate, 1)
      if (Number.isInteger(trip.persons)) booking.bookingGuests.value = Math.max(1, Math.min(4, trip.persons))
      search.searchHotels()
    }
    const bookId = router?.currentRoute?.value?.query?.book ?? null
    if (bookId) {
      const hotel = hotelCatalog.find(item => String(item.id) === String(bookId))
      if (hotel) openBooking(hotel)
    }
  }

  return {
    travel,
    // 搜索与筛选
    ...search,
    searchTabs: ref(searchTabs),
    locationSuggestions: ref(locationSuggestions),
    facilityList: ref(facilityList),
    facilityIcons,
    // 列表与详情
    featuredHotels,
    featuredReviews,
    reviewList,
    newReview,
    selectedHotel,
    isModalOpen,
    // 预订
    ...booking,
    today,
    openBooking,
    confirmBooking,
    closeBooking: booking.closeBooking,
    bookHotel,
    goToOrders,
    resetFilters,
    scrollToHotels,
    scrollToSearch,
    showHotelDetails,
    closeModal,
    isFavorite,
    toggleFavorite,
    addReview,
    initialize,
    // 价格提醒
    showDealsModal,
    hotelPriceSubscriptions,
    hotelDeals,
    hotelAlerts,
    subscribeHotelPrice,
    isHotelPriceSubscribed: priceAlerts.isSubscribed,
    unsubscribeHotelPrice: priceAlerts.unsubscribe,
    checkingPrices: priceAlerts.checkingPrices,
    priceCheckResults: priceAlerts.priceCheckResults,
    checkHotelPrices: priceAlerts.checkNow,
    countAlertsFor: sub => countAlertsFor(travel.alerts, sub),
    editingTargetId: priceAlerts.editingTargetId,
    targetDraft: priceAlerts.targetDraft,
    startEditTarget: priceAlerts.startEditTarget,
    cancelEditTarget: priceAlerts.cancelEditTarget,
    saveTargetPrice: priceAlerts.saveTargetPrice,
    favoriteHotels
  }
}
