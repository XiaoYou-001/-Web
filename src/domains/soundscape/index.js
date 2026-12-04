/**
 * soundscape 域公开出口。
 *
 * 跨层/跨域代码只能引用本文件，域的其余文件属于内部实现，可以在域内自由重构。
 * 业务域内部的模块管理请勿绕过本文件直接 import 其他域的路径。
 */
export {
  SoundscapeEngine,
  CONTROLS,
  CONTROL_KEYS,
  normalizeSounds,
  blendSounds,
  describeSounds,
  soundSignature
} from './soundscape.js'

export { CITY_PRESETS, findCityPreset } from './soundscapes.js'

export {
  DEFAULT_DWELL_MS,
  MIN_DWELL_MS,
  MAX_DWELL_MS,
  soundDistance,
  biggestShifts,
  buildRoute,
  clampDwell,
  routeDuration,
  summarizeRoute,
  resolveProgress,
  timeline,
  positionAt
} from './soundRoute.js'

export {
  SOUNDPRINT_PREFIX,
  MAX_PRINTS,
  soundprintKey,
  emptySoundprints,
  readSoundprints,
  captureSoundprint,
  removeSoundprint,
  groupByCity
} from './soundprintService.js'

export {
  CARD_WIDTH,
  CARD_HEIGHT,
  CARD_MIN_HEIGHT,
  CARD_BRAND,
  cardFont,
  cardText,
  shareFileName,
  wrapText,
  layoutShareCard,
  stopBars,
  drawShareCard,
  renderShareCard
} from './soundShareCard.js'
