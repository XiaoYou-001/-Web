/**
 * attractions 域公开出口。
 *
 * 跨层代码（路由、视图）只引用本文件；域内实现可自由重构。
 * 价格提醒的通用内核不是本域的实现，而是"由调用方注入的工厂"：
 * 域内 `useAttractionPriceAlerts` 只声明需要它，不 import 任何其它域。
 */
export { attractionCatalog, findAttraction, attractionRegions, attractionTypes } from './data/attractionCatalog.js'
export { createAttractionsPage } from './createAttractionsPage.js'
export { MAX_COMPARE } from './composables/useAttractionCompare.js'
