/**
 * timel 域公开出口。
 *
 * 跨层/跨域代码只能引用本文件，域的其余文件属于内部实现，可以在域内自由重构。
 * 能力分区：
 *   timel.js         信笺草稿校验、投递日计算、状态推演
 *   postmark.js      时区邮戳的编解码与区间描述
 *   timeCodes.js     时辰/星期/干支等时间码
 *   timelService.js  按账号隔离的持久化（键 timel:v1:<账号>）
 */
export {
  ADDRESS_FIELDS,
  MAX_BODY,
  MAX_HORIZON_DAYS,
  DELIVERY_HOUR,
  LETTER_STATUS,
  HORIZON_PRESETS,
  printMark,
  deliveryDayOf,
  buildLetter,
  openInstant,
  normalizeDraft,
  serialOf,
  horizonOptions,
  checkDeliveryDay,
  letterState,
  sortLetters,
  groupLetters,
  coverLines,
  excerpt
} from './timel.js'

export { TIME_ZONES, findTimeZone, safeInstantInZone, decodePostmark, postmarkGap, formatGap } from './postmark.js'

export { isoDay, dayFromNow } from './timeCodes.js'

export {
  TIMEL_PREFIX,
  MAX_LETTERS,
  timelKey,
  emptyLetters,
  readLetters,
  sendLetter,
  openLetter,
  removeLetter,
  summarizeLetters
} from './timelService.js'
