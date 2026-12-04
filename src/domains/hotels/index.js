/**
 * hotels 域公开出口。
 *
 * 跨层/跨域代码只能引用本文件，域的其余文件属于内部实现，可以在域内自由重构。
 * 业务域内部的模块管理请勿绕过本文件直接 import 其他域的路径。
 */
export { hotelCatalog, findHotel } from './data/hotelCatalog.js'
export { createHotelsPage } from './createHotelsPage.js'
export { createPriceAlertControls } from './composables/priceAlertControls.js'
export { ROOM_TYPES, useHotelBooking } from './composables/useHotelBooking.js'
export { useHotelSearch } from './composables/useHotelSearch.js'
export { nightsBetween, roomStock, stableHash, normalizeTargetPrice, summarizePriceCheck, countAlertsFor, suggestedTargetPrice } from './utils/booking.js'
