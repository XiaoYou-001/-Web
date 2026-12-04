<template>
  <div class="food-view">
    <TravelContextBanner />
    <p v-if="travel.storageError" role="alert">{{ travel.storageError }}</p>
    <header class="food-heading">
      <h1>美食探索与用餐安排</h1>
      <div class="food-stats">
        <div class="stat-chip"><font-awesome-icon :icon="['fas', 'heart']" /><span>{{ favorites.length }}</span><em>收藏餐厅</em></div>
        <div class="stat-chip"><font-awesome-icon :icon="['fas', 'utensils']" /><span>{{ plannedMeals.count }}</span><em>已安排用餐</em></div>
        <div class="stat-chip"><font-awesome-icon :icon="['fas', 'circle-dollar-to-slot']" /><span>{{ plannedMeals.unknownCost }}</span><em>费用待确认</em></div>
      </div>
    </header>

    <section class="search-panel" aria-label="搜索真实餐厅">
      <div class="search-row">
        <label><span class="field-name">城市</span><input v-model="city" placeholder="城市，如杭州" @keydown.enter="submitOnEnter($event, search)"></label>
        <label class="keyword"><span class="field-name">餐厅或菜品</span><input v-model="keyword" placeholder="搜索餐厅、菜品或地标" @keydown.enter="submitOnEnter($event, search)"></label>
        <button type="button" class="search-btn" aria-label="搜索真实地点" :disabled="searching" @click="search">
          <font-awesome-icon :icon="['fas', searching ? 'spinner' : 'magnifying-glass']" :class="{ spinning: searching }" />
          {{ searching ? '搜索中…' : '搜索' }}
        </button>
      </div>
      <details class="search-options">
        <summary>常用搜索词</summary>
      <div class="keyword-chips" role="group" aria-label="常用搜索词">
        <button v-for="word in FOOD_KEYWORDS" :key="word" type="button" @click="applyKeyword(word)">{{ word }}</button>
      </div>
        <p class="search-hint">地点来自高德地图。未标明人均价格时，可自行填写预算。</p>
      </details>
      <p v-if="searchError" class="error-line" role="alert">{{ searchError }} <button type="button" @click="search">重试</button></p>
    </section>

    <section v-if="results.length" class="result-section" aria-label="搜索结果">
      <h2>搜索结果（{{ results.length }}）</h2>
      <ul class="restaurant-list">
        <li v-for="item in results" :key="item.id" class="restaurant-card">
          <div class="restaurant-head">
            <h3>{{ item.name }}</h3>
            <small>{{ item.city }} · 来源 {{ item.source }}</small>
          </div>
          <p class="restaurant-address">{{ item.address || '地址未提供' }}</p>
          <div class="restaurant-actions">
            <button type="button" @click="openPlan(item)">安排到行程</button>
            <button type="button" :class="{ saved: isFavorite(item.id) }" @click="toggleFavorite(item)">
              {{ isFavorite(item.id) ? '已收藏' : '收藏' }}
            </button>
            <a v-if="placeLink(item)" :href="placeLink(item)" target="_blank" rel="noopener noreferrer">在高德查看</a>
          </div>
          <div v-if="activePlanId === item.id" class="plan-box">
            <p v-if="!travel.ownerId" class="error-line">请登录后把用餐加入旅行。</p>
            <AddMealToTravel v-else :restaurant="item" @added="onMealAdded" />
          </div>
        </li>
      </ul>
    </section>

    <section v-if="!favorites.length && !results.length && !searching" class="food-ideas" aria-label="按美食找餐厅">
      <h2>今天想吃什么？</h2>
      <div class="idea-grid">
        <button v-for="idea in foodIdeas" :key="idea.word" type="button" @click="applyKeyword(idea.word)"
          :aria-label="'搜索' + idea.word">
          <img :src="idea.image" alt="">
          <span>{{ idea.word }} <b aria-hidden="true">↗</b></span>
        </button>
      </div>
    </section>

    <section class="favorites-section" aria-label="我的餐厅收藏">
      <div class="section-head">
        <h2>我的餐厅收藏（{{ favorites.length }}）</h2>
        <p v-if="favoriteError" class="error-line" role="alert">{{ favoriteError }}</p>
      </div>
      <p v-if="!travel.ownerId" class="muted">登录后可保存餐厅收藏与口味备注；当前只能浏览与搜索。</p>
      <p v-else-if="!favorites.length" class="muted">还没有收藏。搜索餐厅后点「收藏」，就能记录口味、人均预算并安排用餐。</p>
      <ul v-else class="restaurant-list">
        <li v-for="favorite in favorites" :key="favorite.id" class="restaurant-card favorite-card">
          <div class="restaurant-head">
            <h3>{{ favorite.name }}</h3>
            <small>{{ favorite.city || '城市待确认' }} · 人均 {{ favorite.budgetPerPerson == null ? '待确认' : `¥${favorite.budgetPerPerson}` }}</small>
          </div>
          <p class="restaurant-address">{{ favorite.address || '地址未提供' }}</p>
          <p v-if="favorite.taste" class="taste">口味：{{ favorite.taste }}</p>
          <p v-if="favorite.note" class="note-line">备注：{{ favorite.note }}</p>
          <form v-if="editingFavoriteId === favorite.id" class="favorite-form" @submit.prevent="saveFavoriteEdit(favorite)">
            <label>口味或菜系 <input v-model="editDraft.taste" maxlength="120" placeholder="例如：微辣、杭帮菜"></label>
            <label>人均预算（元，可留空）<input v-model="editDraft.budgetPerPerson" type="number" min="0" step="0.01" placeholder="待确认"></label>
            <label>备注 <input v-model="editDraft.note" maxlength="240" placeholder="例如：适合带长辈"></label>
            <div class="favorite-form-actions">
              <button type="submit">保存</button>
              <button type="button" @click="editingFavoriteId = ''">取消</button>
            </div>
          </form>
          <div class="restaurant-actions">
            <button type="button" @click="openPlan(favoriteToRestaurant(favorite), favorite.id)">安排到行程</button>
            <button type="button" @click="startEdit(favorite)">编辑备注</button>
            <button type="button" class="danger" @click="remove(favorite)">删除收藏</button>
            <a v-if="placeLink(favorite)" :href="placeLink(favorite)" target="_blank" rel="noopener noreferrer">在高德查看</a>
          </div>
          <div v-if="activePlanId === `fav-${favorite.id}`" class="plan-box">
            <AddMealToTravel :restaurant="favoriteToRestaurant(favorite)" @added="onMealAdded" />
          </div>
        </li>
      </ul>
    </section>

    <section v-if="travel.ownerId" class="planned-section" aria-label="已安排的用餐">
      <div class="section-head">
        <h2>旅行用餐概览</h2>
        <label>旅行
          <select v-model="overviewRouteId">
            <option value="">请选择旅行</option>
            <option v-for="item in travel.routes" :key="item.id" :value="String(item.id)">{{ item.title }}</option>
          </select>
        </label>
      </div>
      <template v-if="overviewRoute">
        <p class="muted">
          已安排 {{ overviewMeals.count }} 项 · 预计用餐费用 {{ mealCostLabel(overviewMeals) }}
          · <router-link :to="{ name: 'route-detail', params: { id: String(overviewRoute.id) } }">在旅行工作台替换餐厅或移回候选池</router-link>
        </p>
        <p v-if="overviewMeals.missingDates.length" class="warn-line">{{ overviewMeals.missingDates.length }} 天还没有用餐安排：{{ overviewMeals.missingDates.slice(0, 5).join('、') }}</p>
        <ul class="meal-planned-list">
          <li v-for="meal in overviewMeals.meals" :key="meal.activity.id">
            <strong>{{ meal.date }} {{ meal.activity.time }}</strong> {{ meal.activity.slotLabel }} · {{ meal.activity.title }}
            <small>人均 {{ meal.activity.meal?.budgetPerPerson == null ? '待确认' : `¥${meal.activity.meal.budgetPerPerson}` }}</small>
          </li>
        </ul>
        <p v-if="!overviewMeals.count" class="muted">这个旅行还没有安排用餐。</p>
      </template>
      <p v-else class="muted">选择一次旅行查看每天的用餐安排。</p>
    </section>
  </div>
</template>
<script setup>
import { submitOnEnter } from '../shared/ui/keyboard.js'
import { computed, ref } from 'vue'
import TravelContextBanner from '../components/TravelContextBanner.vue'
import AddMealToTravel from '../components/AddMealToTravel.vue'
import { FontAwesomeIcon } from '../shared/ui/fontAwesome.js'
import { useTravelStore } from '../stores/travel.js'
import { useTravelContext } from '../composables/useTravelContext.js'
import { searchPlaces, placeLink } from '../services/mapPlaces.js'
import { listFavorites, saveFavorite, updateFavorite, removeFavorite } from '../services/foodService.js'
import { FOOD_KEYWORDS, mealCoverage, mealCostLabel } from '../utils/dining.js'

const foodIdeas = [
  { word: '拉面', image: '/images/web/food-noodles.jpg' },
  { word: '披萨', image: '/images/web/food-pizza.jpg' },
  { word: '咖啡', image: '/images/web/food-coffee.jpg' }
]
const travel = useTravelStore()
const context = useTravelContext()
const keyword = ref('')
const city = ref('')
const results = ref([])
const searching = ref(false)
const searchError = ref('')
const favorites = ref([])
const favoriteError = ref('')
const editDraft = ref({ taste: '', budgetPerPerson: '', note: '' })
const editingFavoriteId = ref('')
const activePlanId = ref('')
const overviewRouteId = ref('')
let controller = null

const overviewRoute = computed(() => travel.routes.find(item => String(item.id) === overviewRouteId.value) || null)
const overviewMeals = computed(() => overviewRoute.value ? mealCoverage(overviewRoute.value) : { count: 0, meals: [], estimatedTotal: 0, missingDates: [], unknownCost: 0 })
const plannedMeals = computed(() => {
  const totals = { count: 0, unknownCost: 0 }
  for (const route of travel.routes) {
    const coverage = mealCoverage(route)
    totals.count += coverage.count
    totals.unknownCost += coverage.unknownCost
  }
  return totals
})

function loadFavorites() {
  if (!travel.ownerId) { favorites.value = []; return }
  try {
    favorites.value = listFavorites(travel.ownerId)
    favoriteError.value = ''
  } catch (cause) {
    favoriteError.value = cause.message || '餐厅收藏读取失败'
    favorites.value = []
  }
}

function applyKeyword(word) {
  keyword.value = word
  search()
}

async function search() {
  if (!keyword.value.trim()) { searchError.value = '请输入餐厅、菜系或地标名称'; return }
  controller?.abort()
  const current = new AbortController()
  controller = current
  searching.value = true
  searchError.value = ''
  results.value = []
  try {
    const found = await searchPlaces(keyword.value, city.value, { signal: current.signal })
    if (current.signal.aborted) return
    results.value = found
    if (!found.length) searchError.value = '没有找到匹配地点，请补充城市或换个关键词。'
  } catch (cause) {
    if (!current.signal.aborted) searchError.value = cause.message || '地点查询失败，请重试'
  } finally {
    if (controller === current) searching.value = false
  }
}

function isFavorite(restaurantId) {
  return favorites.value.some(item => item.restaurantId === restaurantId)
}

function toggleFavorite(item) {
  if (!travel.ownerId) { favoriteError.value = '请登录后再收藏餐厅'; return }
  try {
    if (isFavorite(item.id)) {
      const existing = favorites.value.find(favorite => favorite.restaurantId === item.id)
      removeFavorite(travel.ownerId, existing.id)
    } else {
      saveFavorite(travel.ownerId, item)
    }
    loadFavorites()
  } catch (cause) {
    favoriteError.value = cause.message || '收藏失败'
  }
}

function openPlan(restaurant, favoriteId = '') {
  const restaurantId = restaurant?.id || ''
  const key = favoriteId ? `fav-${favoriteId}` : restaurantId
  activePlanId.value = activePlanId.value === key ? '' : key
}

function onMealAdded() {
  activePlanId.value = ''
}

function favoriteToRestaurant(favorite) {
  return {
    id: favorite.restaurantId,
    name: favorite.name,
    address: favorite.address,
    city: favorite.city,
    location: favorite.location,
    coordinateSystem: favorite.coordinateSystem,
    source: favorite.source
  }
}

function startEdit(favorite) {
  editingFavoriteId.value = favorite.id
  editDraft.value = {
    taste: favorite.taste || '',
    budgetPerPerson: favorite.budgetPerPerson == null ? '' : String(favorite.budgetPerPerson),
    note: favorite.note || ''
  }
}

function saveFavoriteEdit(favorite) {
  try {
    updateFavorite(travel.ownerId, favorite.id, {
      taste: editDraft.value.taste,
      budgetPerPerson: editDraft.value.budgetPerPerson === '' ? null : editDraft.value.budgetPerPerson,
      note: editDraft.value.note
    })
    editingFavoriteId.value = ''
    loadFavorites()
  } catch (cause) {
    favoriteError.value = cause.message || '保存失败'
  }
}

function remove(favorite) {
  try {
    removeFavorite(travel.ownerId, favorite.id)
    if (editingFavoriteId.value === favorite.id) editingFavoriteId.value = ''
    loadFavorites()
  } catch (cause) {
    favoriteError.value = cause.message || '删除失败'
  }
}

// 在 setup 阶段读取本账号收藏，SSR 与首屏都能直接展示。
const initialRoute = context.value
city.value = initialRoute?.destinations?.[0] || initialRoute?.destination || ''
overviewRouteId.value = initialRoute ? String(initialRoute.id) : (travel.routes[0] ? String(travel.routes[0].id) : '')
loadFavorites()
</script>
<style scoped>
.food-view{max-width:1200px;margin:0 auto;padding:20px;text-align:left}
.food-heading,.food-stats,.stat-chip{display:flex;align-items:baseline;flex-wrap:wrap}
.food-heading{gap:4px 18px;padding:18px 0 6px}
.food-heading h1{margin:0;font-family:var(--font-serif);font-size:clamp(26px,3vw,38px);font-weight:600;letter-spacing:-.03em}
.food-stats{gap:10px;color:var(--text-muted);font-size:12px}
.stat-chip{gap:3px}
.stat-chip svg{display:none}
.stat-chip em{font-style:normal}
.search-panel{margin:12px 0;padding:14px;background:var(--paper-card);border:1px solid var(--border);border-radius:var(--radius)}
.search-row{display:grid;grid-template-columns:minmax(84px,145px) minmax(0,1fr) auto;gap:6px}
.search-row label{display:flex;min-width:0}
.field-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.search-row input{width:100%;min-width:0;padding:9px 10px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--paper-card);color:var(--text-main)}
.search-row input:focus{border-color:var(--primary);outline:2px solid var(--accent);outline-offset:1px}
.search-options{margin-top:6px;color:var(--text-secondary);font-size:13px}
.search-options summary{cursor:pointer;width:fit-content;padding:4px 0}
.food-view h2{font-family:var(--font-serif);font-size:clamp(18px,2vw,24px);font-weight:600;margin:20px 0 10px}
.idea-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(6px,1vw,14px)}
.idea-grid button{position:relative;isolation:isolate;height:clamp(110px,16vw,185px);overflow:hidden;border:1px solid var(--border);border-radius:var(--radius);padding:14px;display:flex;align-items:flex-end;color:var(--text-on-primary);background:var(--primary-3);cursor:pointer;transition:border-color .2s ease}
.idea-grid button:hover{border-color:var(--gold)}
.idea-grid img,.idea-grid button::before{position:absolute;inset:0;width:100%;height:100%}
.idea-grid img{object-fit:cover;z-index:-2}
.idea-grid button::before{content:"";background:linear-gradient(transparent 35%,rgba(25,56,44,.82));z-index:-1}
.idea-grid span{display:flex;align-items:center;justify-content:space-between;width:100%;font-family:var(--font-serif);font-size:clamp(16px,2vw,24px);font-weight:600}
.idea-grid b{font-size:15px}
.search-btn{display:flex;align-items:center;gap:6px;padding:10px 16px;background:var(--primary);color:var(--text-on-primary);border:1px solid var(--primary);border-radius:var(--radius-sm);cursor:pointer;min-height:42px}
.search-btn:hover{background:var(--primary-3)}
.search-btn:disabled{opacity:.65;cursor:progress}
.keyword-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.keyword-chips button{padding:6px 12px;border:1px solid var(--border-strong);background:var(--paper-card);border-radius:999px;cursor:pointer;color:var(--text-secondary)}
.keyword-chips button:hover{border-color:var(--primary);color:var(--primary)}
.search-hint{margin:10px 0 0;font-size:12px;color:var(--text-muted)}
.error-line{margin:8px 0 0;color:var(--danger)}
.warn-line{color:var(--warning)}
.muted{color:var(--text-muted)}
.restaurant-list{list-style:none;padding:0;margin:12px 0;display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.restaurant-card{padding:16px;background:var(--paper-card);border:1px solid var(--border);border-radius:var(--radius);transition:border-color .2s ease}
.restaurant-card:hover{border-color:var(--gold)}
.restaurant-head{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:baseline}
.restaurant-head h3{margin:0;font-family:var(--font-serif);font-size:17px;font-weight:600;color:var(--text-main)}
.restaurant-head small{color:var(--text-muted)}
.restaurant-address{margin:6px 0;color:var(--text-secondary);font-size:13px}
.restaurant-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.restaurant-actions button,.favorite-form button{padding:7px 12px;border:1px solid var(--border-strong);background:var(--paper-card);border-radius:var(--radius-sm);cursor:pointer;color:var(--primary-2)}
.restaurant-actions button:hover,.favorite-form button:hover{border-color:var(--primary)}
.restaurant-actions button.saved{background:var(--paper-sunken);border-color:var(--primary);color:var(--primary-3)}
.restaurant-actions button.danger{color:var(--danger)}
.restaurant-actions a{font-size:13px;color:var(--primary);align-self:center}
.plan-box{margin-top:10px}
.taste{margin:4px 0;color:var(--primary-2);font-size:13px}
.note-line{margin:4px 0;color:var(--text-secondary);font-size:13px}
.favorite-form{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0}
.favorite-form label{display:grid;gap:4px;font-size:13px;color:var(--text-secondary)}
.favorite-form input{padding:8px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--paper-card)}
.favorite-form-actions{display:flex;gap:8px;align-items:flex-end}
.section-head{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:baseline}
.section-head label{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--text-secondary)}
.section-head select{padding:8px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--paper-card);color:var(--text-main);max-width:100%}
.meal-planned-list{list-style:none;padding:0;margin:10px 0;display:grid;gap:6px}
.meal-planned-list li{padding:10px 12px;background:var(--paper-card);border:1px solid var(--border);border-left:2px solid var(--gold);border-radius:var(--radius-sm);font-size:14px}
.meal-planned-list small{margin-left:8px;color:var(--text-muted)}
.favorites-section,.planned-section{margin-top:28px}
.spinning{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (max-width:640px){.food-view{padding:12px}.search-row{grid-template-columns:80px minmax(0,1fr) auto}.search-btn{padding:8px}.search-btn svg{display:none}.restaurant-list{grid-template-columns:1fr}}
.muted a { text-decoration: underline; text-underline-offset: 2px; }

/* —— 空状态：进到「我的餐厅收藏」还没内容时，给一块宣纸提示区而不是一行灰字 —— */
.favorites-section > .muted,
.planned-section > .muted {
  display: block;
  margin: 12px 0 0;
  max-width: 100%;
  padding: 22px 20px;
  text-align: center;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-secondary);
  background: var(--paper-sunken);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
}
.favorites-section > .muted a,
.planned-section > .muted a { color: var(--primary); }
</style>
