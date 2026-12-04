/**
 * 价格提醒的通用内核（酒店域与景点域共用，但**不跨域引用**）。
 *
 * 两个域都需要"订阅降价提醒 / 取消订阅 / 立即检查 / 编辑目标价"这一套动作，
 * 区别只是 `type`（hotel / attraction）与提示文案。把内核放在 hotels/utils 下
 * 会迫使 attractions 域引用 hotels 域（架构禁止），所以这里只放**纯函数 + 依赖注入**：
 * 调用方把自己的 store、feedback、alertsService 传进来，本文件不 import 任何域。
 */
import { ref } from 'vue'
import { countAlertsFor, normalizeTargetPrice, summarizePriceCheck } from '../utils/booking.js'

/**
 * @param {object} deps
 * @param {'hotel'|'attraction'} deps.type 订阅类型
 * @param {object} deps.travel travel store（提供 subscriptions/alerts/subscribe/updateSubscription/unsubscribe/refresh/ownerId）
 * @param {object} deps.auth auth store（提供 isAuthenticated）
 * @param {object} deps.feedback useFeedback() 返回值
 * @param {object} deps.alerts alertsService
 */
export function createPriceAlertControls({ type, travel, auth, feedback, alerts }) {
  // 每轮检查的"轮次"，喂给确定性模拟，让价格逐步下探
  let checkIndex = 0
  const checkingPrices = ref(false)
  const priceCheckResults = ref([])
  const editingTargetId = ref(null)
  const targetDraft = ref(0)

  const subscriptions = () => travel.subscriptions.filter(sub => sub.type === type)
  const alertsFor = sub => countAlertsFor(travel.alerts, sub)

  /** 订阅某个条目的降价提醒；重复订阅由 store 去重。 */
  function subscribe(item, ratio) {
    try {
      travel.subscribe({
        itemId: item.id,
        itemName: item.name,
        type,
        targetPrice: Math.max(0, Math.round((Number(item.price) || 0) * ratio) / 100),
        currentPrice: item.price,
        location: item.location
      })
      feedback.success(`已保存 ${item.name} 的价格提醒订阅（本地演示）`)
    } catch (error) {
      feedback.error(error.message)
    }
  }

  /** 已订阅且仍生效？ */
  function isSubscribed(itemId) {
    return subscriptions().some(sub => String(sub.itemId) === String(itemId) && sub.active)
  }

  /** 取消订阅。确认弹窗通过后再写入，避免误操作。 */
  async function unsubscribe(subscriptionId) {
    const ownerId = travel.ownerId
    const confirmed = await feedback.confirm('确定要取消此价格提醒吗？', { confirmLabel: '取消订阅' })
    if (!confirmed || ownerId !== travel.ownerId) return
    try {
      travel.unsubscribe(subscriptionId)
      feedback.success('已取消订阅')
    } catch (error) {
      feedback.error(error.message)
    }
  }

  function startEditTarget(sub) {
    editingTargetId.value = sub.id
    targetDraft.value = sub.targetPrice
  }

  function cancelEditTarget() {
    editingTargetId.value = null
    targetDraft.value = 0
  }

  function saveTargetPrice(sub) {
    const value = normalizeTargetPrice(targetDraft.value)
    if (value === null) {
      feedback.error('请输入有效的目标价格')
      return
    }
    try {
      travel.updateSubscription(sub.id, { targetPrice: value })
      editingTargetId.value = null
      feedback.success('目标价格已更新')
    } catch (error) {
      feedback.error(error.message)
    }
  }

  /** 立即检查全部本类型订阅（演示：确定性模拟降价）。 */
  async function checkNow() {
    if (checkingPrices.value) return
    if (!auth.isAuthenticated) {
      feedback.info('请先登录后再检查价格订阅')
      return
    }
    checkingPrices.value = true
    priceCheckResults.value = []
    const results = await alerts.checkAllNow({ checkIndex: checkIndex++ })
    checkingPrices.value = false
    travel.refresh()
    priceCheckResults.value = summarizePriceCheck(results)
    if (results.length > 0) feedback.success(`已触发 ${results.length} 条价格提醒`)
  }

  return {
    checkingPrices,
    priceCheckResults,
    editingTargetId,
    targetDraft,
    alertsFor,
    subscribe,
    isSubscribed,
    unsubscribe,
    startEditTarget,
    cancelEditTarget,
    saveTargetPrice,
    checkNow
  }
}
