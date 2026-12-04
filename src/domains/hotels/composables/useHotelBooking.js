/**
 * 酒店预订状态机：房型定价、晚数、优惠、低价日历。
 *
 * 这些计算原先埋在 HotelsView 的 setup 里（约 90 行），既无法单测也无法被
 * 其它入口（个人中心的"再订一次"）复用时只能复制粘贴。现在集中在这里：
 * **全部输入通过 ref 传入，全部输出是只读 computed**，视图只负责渲染与调用动作。
 */
import { computed, ref } from 'vue'
import { addCalendarDays, localDateString } from '../../../utils/date.js'
import { nightsBetween, roomStock, stableHash } from '../utils/booking.js'

/** 房型：名称 + 相对挂牌价的倍率。倍率越高房型越好。 */
export const ROOM_TYPES = Object.freeze([
  { name: '标准大床房', rate: 1 },
  { name: '豪华双床房', rate: 1.35 },
  { name: '行政套房', rate: 2.2 }
])

/** 取消政策倍率：免费取消要多付约 12%「灵活价」，不可退款走挂牌折扣。 */
const POLICY_RATE = { flexible: 1.12, nonrefundable: 1 }

/**
 * @param {object} [initial] 初始值（测试与深链可预填）
 * @param {string} [initial.checkIn] 入住日 YYYY-MM-DD
 * @param {string} [initial.checkOut] 离店日 YYYY-MM-DD
 * @param {number} [initial.rooms] 房间数 1~3
 * @param {number} [initial.guests] 宾客数 1~4
 * @param {string} [initial.roomType] 房型名
 * @param {string} [initial.policy] 'flexible' | 'nonrefundable'
 */
export function useHotelBooking(initial = {}) {
  const bookingOpen = ref(false)
  const bookingHotel = ref(null)
  const bookingCheckIn = ref(initial.checkIn || '')
  const bookingCheckOut = ref(initial.checkOut || '')
  const bookingRooms = ref(initial.rooms ?? 1)
  const bookingGuests = ref(initial.guests ?? 2)
  const bookingRoomType = ref(initial.roomType || ROOM_TYPES[0].name)
  const bookingPolicy = ref(initial.policy || 'flexible')

  const policyRate = computed(() => POLICY_RATE[bookingPolicy.value] ?? 1)

  const roomTypePrice = (hotel, name) => {
    const rate = ROOM_TYPES.find(item => item.name === name)?.rate ?? 1
    return Math.round((Number(hotel?.price) || 0) * rate * policyRate.value)
  }

  const roomTypesWithPrice = hotel => ROOM_TYPES.map(item => ({ ...item, price: roomTypePrice(hotel, item.name) }))
  const bookingNights = computed(() => nightsBetween(bookingCheckIn.value, bookingCheckOut.value))
  const bookingSubtotal = computed(() => {
    if (!bookingHotel.value) return 0
    return (bookingNights.value || 1) * bookingRooms.value * roomTypePrice(bookingHotel.value, bookingRoomType.value)
  })
  // 仅「不可退款特惠」享受挂牌折扣；免费取消是灵活价，不再叠加折扣
  const bookingDiscount = computed(() => {
    if (bookingPolicy.value !== 'nonrefundable' || !bookingHotel.value?.discount) return 0
    return Math.round(bookingSubtotal.value * (bookingHotel.value.discount / 100))
  })
  // 灵活价相对挂牌价的溢价部分，用于订单明细中的「免费取消」行
  const bookingFlexCharge = computed(() => {
    if (bookingPolicy.value !== 'flexible') return 0
    const base = bookingSubtotal.value
    return Math.round(base - base / POLICY_RATE.flexible)
  })
  const bookingTotal = computed(() => bookingSubtotal.value - bookingDiscount.value)

  const currentRoomStock = computed(() =>
    bookingHotel.value ? roomStock(bookingHotel.value, bookingRoomType.value) : 0
  )
  const isStockLow = computed(() => currentRoomStock.value <= 2)

  /** 未来 14 天每晚价格，最低价日打标（周末上浮 12%，其余按确定性哈希波动 ±10%）。 */
  const bookingCalendarDays = computed(() => {
    const hotel = bookingHotel.value
    if (!hotel) return []
    const base = roomTypePrice(hotel, ROOM_TYPES[0].name)
    const week = '日一二三四五六'
    const days = []
    let lowest = Infinity
    for (let offset = 0; offset < 14; offset++) {
      const dateStr = addCalendarDays(localDateString(), offset)
      const date = new Date(`${dateStr}T00:00:00`)
      const weekend = date.getDay() === 0 || date.getDay() === 6 ? 1.12 : 1
      const variation = 0.9 + (stableHash(`${hotel.id}:${dateStr}`) % 20) / 100
      const price = Math.round(base * weekend * variation)
      days.push({ date: dateStr, label: `${date.getMonth() + 1}/${date.getDate()}`, wd: week[date.getDay()], price })
      if (price < lowest) lowest = price
    }
    for (const day of days) day.isLowest = day.price === lowest
    return days
  })

  /** 点击低价日历的某一天：设为入住日，并在需要时自动补一晚离店。 */
  function pickBookingDate(day) {
    const previousCheckIn = bookingCheckIn.value
    const previousCheckOut = bookingCheckOut.value
    bookingCheckIn.value = day.date
    const minimumCheckOut = addCalendarDays(day.date, 1)
    const keepPrevious = previousCheckIn === day.date && previousCheckOut && new Date(previousCheckOut) > new Date(day.date)
    if (!previousCheckOut || previousCheckIn !== day.date || new Date(previousCheckOut) <= new Date(day.date)) {
      bookingCheckOut.value = keepPrevious ? previousCheckOut : minimumCheckOut
    }
  }

  /** 打开展示而非编辑：把候选酒店的默认值写进来。 */
  function openBooking(hotel, { checkIn, checkOut, guests } = {}) {
    bookingHotel.value = hotel
    bookingCheckIn.value = checkIn || localDateString()
    bookingCheckOut.value = checkOut && nightsBetween(checkIn, checkOut) > 0
      ? checkOut
      : addCalendarDays(bookingCheckIn.value, 1)
    bookingRooms.value = 1
    bookingGuests.value = Number.isInteger(guests) ? Math.max(1, Math.min(4, guests)) : bookingGuests.value
    bookingRoomType.value = ROOM_TYPES[0].name
    bookingPolicy.value = 'flexible'
    bookingOpen.value = true
  }

  function closeBooking() {
    bookingOpen.value = false
    bookingHotel.value = null
  }

  return {
    bookingOpen,
    bookingHotel,
    bookingCheckIn,
    bookingCheckOut,
    bookingRooms,
    bookingGuests,
    bookingRoomType,
    bookingPolicy,
    bookingFlexCharge,
    bookingNights,
    bookingSubtotal,
    bookingDiscount,
    bookingTotal,
    bookingCalendarDays,
    currentRoomStock,
    isStockLow,
    roomTypePrice,
    roomTypesWithPrice,
    pickBookingDate,
    openBooking,
    closeBooking
  }
}
