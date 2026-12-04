/**
 * 景点价格提醒。
 *
 * 订阅/取消/立即检查的通用内核放在 `src/domains/hotels/utils/priceAlertControls.js`，
 * 但架构规则禁止跨域直接引用（attractions 不能 import hotels）。所以这里**不 import 它**，
 * 而是由视图把内核工厂注入进来 —— 内核本身是「纯函数 + 依赖注入」，与哪个域无关。
 * 这样两个域各自拥有自己的入口，共享实现却没有任何域间耦合。
 */
import { computed, ref } from 'vue'
import alertsService from '../../../services/alertsService.js'

/**
 * @param {object} deps
 * @param {(options: object) => object} deps.createPriceAlertControls 由组合根注入的通用内核工厂
 * @param {object} deps.travel travel store
 * @param {object} deps.auth auth store
 * @param {object} deps.feedback useFeedback() 返回值
 */
export function useAttractionPriceAlerts({ createPriceAlertControls, travel, auth, feedback }) {
  const showDealsModal = ref(false)
  const activeDealsTab = ref('hot')
  const dealAlerts = ref([])

  const controls = createPriceAlertControls({ type: 'attraction', travel, auth, feedback, alerts: alertsService })

  const priceSubscriptions = computed(() => travel.subscriptions.filter(sub => sub.type === 'attraction'))
  const hotDeals = computed(() => alertsService.getHotDeals())
  const triggeredAlertCount = computed(() => travel.alerts.length)

  /** 订阅目标价取挂牌价的 90%（景点通常打折幅度有限）。 */
  const subscribePriceAlert = attraction => controls.subscribe(attraction, 90)

  /** 进入页面时预取前 3 条热门优惠（页头角标用）。 */
  function loadDealAlerts() {
    dealAlerts.value = alertsService.getHotDeals().slice(0, 3)
  }

  return {
    showDealsModal,
    activeDealsTab,
    dealAlerts,
    priceSubscriptions,
    hotDeals,
    triggeredAlertCount,
    subscribePriceAlert,
    isPriceSubscribed: controls.isSubscribed,
    unsubscribePriceAlert: controls.unsubscribe,
    checkingPrices: controls.checkingPrices,
    priceCheckResults: controls.priceCheckResults,
    checkNowPrices: controls.checkNow,
    countAlertsFor: controls.alertsFor,
    loadDealAlerts
  }
}
