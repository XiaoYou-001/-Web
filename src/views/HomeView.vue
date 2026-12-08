<template>
  <div class="home">
    <header class="topbar">
      <strong class="brand"><span class="brand-mark" aria-hidden="true">◈</span> 第零经线（Meridion Zero）</strong>
      <div class="actions">
        <template v-if="isAuthenticated">
          <router-link v-if="travel.resumeRoute" class="link resume-trip" :title="travel.resumeRoute.title" :to="{ name: 'route-detail', params: { id: travel.resumeRoute.id } }">继续规划</router-link>
          <router-link class="user-chip" to="/profile" title="进入个人中心">
            <app-image :src="auth.user.avatar" alt="用户头像" class="avatar" kind="avatar" loading="eager" />
            <span class="username">{{ username }}</span>
          </router-link>
          <button class="icon-btn" @click="logout" title="退出登录">
            <span>退出</span>
          </button>
        </template>
        <template v-else>
          <router-link to="/login" class="link">登录</router-link>
          <router-link to="/register" class="link link-primary">注册</router-link>
        </template>
      </div>
    </header>

    <DestinationGallery :places="places" v-model="selected" @plan="planning = true" />
    <PlanDialog v-if="planning" :place="place" @close="planning = false" />
    <div class="content">
      <section class="planner">
        <div class="planner-copy">
          <p class="eyebrow">下一步</p>
          <!-- 首页此前没有 h1（由画廊切片动态生成），这里补上页面级标题，h2/h3 保持原有层级 -->
          <h1 class="planner-title">我的行程</h1>
          <p class="lede">{{ travel.routes.length ? '接着安排你的下一段旅程。' : '选好目的地和日期，让 AI 帮我们安排每天的路线。' }}</p>
          <router-link class="plan-link" to="/routes">
            规划行程 <span aria-hidden="true">→</span>
          </router-link>
        </div>
        <div class="itinerary" v-if="travel.routes.length">
          <h3>继续规划</h3>
          <router-link class="stop" v-for="trip in travel.routes.slice(0, 3)" :key="trip.id" :to="'/routes/' + trip.id">
            <small>{{ trip.startDate }}</small><b>{{ trip.title }}</b><span aria-hidden="true">↗</span>
          </router-link>
        </div>
        <div v-else class="assistant-link">
          <p class="eyebrow">还没有行程</p>
          <h3>旅行助手</h3>
          <p>出发前，聊聊当地怎么玩。</p>
          <router-link to="/customer-service">咨询旅行助手 <span aria-hidden="true">↗</span></router-link>
        </div>
      </section>
      <TravelTools />
      <footer>© 2026 第零经线（Meridion Zero）</footer>
    </div>
  </div>
</template>

<script>
import AppImage from '../shared/ui/AppImage.js'
import { defineAsyncComponent } from 'vue'
import { useTravelStore } from '../stores/travel.js'
import { useAuthStore } from '../stores/auth.js'

export default {
  name: 'HomeView',
  components: {
    AppImage,
    DestinationGallery: defineAsyncComponent(() => import('../components/home/DestinationGallery.vue')),
    PlanDialog: defineAsyncComponent(() => import('../components/home/PlanDialog.vue')),
    TravelTools: defineAsyncComponent(() => import('../components/home/TravelTools.vue'))
  },
  setup() { return { auth: useAuthStore(), travel: useTravelStore() } },
  data() {
    return {
      selected: 0,
      planning: false,
      places: [
        { short: '杭州', region: '浙江 · 杭州', keyword: '西湖', title: '沿着西湖，慢慢走。',
          description: '从苏堤的树影走到湖边，留一段黄昏给西湖。', image: '/images/web/attr-4.webp',
          stops: ['漫步苏堤', '在花港观鱼看湖', '南山路等日落'] },
        { short: '张家界', region: '湖南 · 张家界', keyword: '张家界', title: '走进峰林深处。',
          description: '循着山间步道，在观景台看石峰从云间露出来。', image: '/images/web/attr-6.webp',
          stops: ['袁家界看峰林', '天子山观景', '沿山间步道返程'] },
        { short: '桂林', region: '广西 · 桂林', keyword: '漓江', title: '在漓江，顺水而行。',
          description: '从兴坪古镇走向江岸，看群峰的倒影随水推开。', image: '/images/web/attr-12.webp',
          stops: ['逛兴坪古镇', '沿漓江散步', '江边看暮色'] }
      ]
    }
  },
  computed: {
    place() { return this.places[this.selected] },
    isAuthenticated() { return this.auth.isAuthenticated },
    username() { return this.auth.user?.nickname || '' }
  },
  methods: {
    logout() {
      this.auth.logout()
      this.$router.replace('/login')
    }
  }
}
</script>

<style scoped>
.home { background: var(--paper); color: var(--text-main); text-align: left; }
.home a { color: inherit; text-decoration: none; }
.home button { font: inherit; cursor: pointer; }
.topbar, .content { width: min(1200px, 91%); margin-inline: auto; }
.topbar, .actions, .user-chip { display:flex; align-items:center; }
.topbar { min-height:64px; justify-content:space-between; }
.actions { gap:14px; font-size:14px; }
.brand { font-size:20px; font-family: var(--font-serif); font-weight: 600; }
.brand-mark { color: var(--gold); }
.link-primary,.icon-btn { background: var(--primary); color: var(--text-on-primary) !important; border:0; border-radius:30px; padding:7px 15px; }
.link-primary:hover,.icon-btn:hover { background: var(--primary-3); }
.user-chip { gap:8px; }
.avatar { width:30px; height:30px; border-radius:50%; object-fit:cover; }

/* —— 我的行程区块：从"两行字的薄块"升级成一段有层次的版面 —— */
.planner {
  display:grid;
  grid-template-columns: 1.15fr 1fr;
  align-items:start;
  gap: clamp(24px, 4vw, 56px);
  padding: clamp(40px, 6vw, 84px) 0 clamp(32px, 4vw, 56px);
}
.eyebrow {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--gold);
}
.planner-copy h1, .planner-copy h2 { margin:0; font-family: var(--font-serif); font-size:clamp(32px, 4.4vw, 54px); font-weight:600; letter-spacing:-0.03em; }
.planner-copy .lede { margin: 14px 0 22px; max-width: 26em; color: var(--text-secondary); font-size: 16px; line-height: 1.75; }
.plan-link {
  display:inline-flex;
  align-items:center;
  gap:10px;
  padding:12px 22px;
  background: var(--primary);
  color: var(--text-on-primary) !important;
  border-radius:30px;
  font-size: 15px;
  transition: background .18s ease;
}
.plan-link:hover { background: var(--primary-3); }

.itinerary,.assistant-link {
  border-left:2px solid var(--gold);
  padding: 6px 0 6px 24px;
  background: linear-gradient(90deg, rgba(177,147,99,.06), transparent 70%);
}
.itinerary h3,.assistant-link h3 {
  margin:0 0 10px;
  font-family: var(--font-serif);
  font-size:22px;
  font-weight:600;
}
.assistant-link p:not(.eyebrow) { margin: 0 0 14px; color: var(--text-secondary); font-size: 14px; line-height: 1.7; }
.assistant-link a { color: var(--primary); border-bottom: 1px solid var(--gold); padding-bottom: 2px; font-size: 14px; }
.assistant-link a:hover { color: var(--primary-3); }
.itinerary .stop {
  display:flex; gap:12px; align-items:baseline;
  padding:10px 0;
  border-bottom:1px dashed var(--border);
  overflow-wrap:anywhere;
}
.itinerary .stop:last-child { border-bottom:0; }
.itinerary .stop small { color: var(--text-muted); font-size:12px; min-width: 5.5em; }
.itinerary .stop b { font-weight: 500; }
footer {
  margin-top: 12px;
  padding: 28px 0 40px;
  border-top: 1px solid var(--border);
  font-size:12px;
  color: var(--text-muted);
}
@media (max-width: 680px) {
  .planner { grid-template-columns: 1fr; }
  /* 首页自带极简顶栏（logo + 我的 + 退出），在窄屏需要更紧凑的间距，
     并把「继续规划」这类次级入口收进小号下划线样式 */
  .topbar { min-height: 52px; width: min(1200px, 92%); }
  .brand { font-size: 17px; }
  .actions { gap: 8px; font-size: 13px; }
  .avatar { width: 26px; height: 26px; }
  .icon-btn { padding: 6px 12px; }
}
</style>
