<template>
  <div class="app-shell">
    <a class="skip-link" href="#main-content">跳到主要内容</a>
    <AppHeader v-if="showHeader" />
    <main id="main-content" tabindex="-1">
      <router-view v-slot="{ Component }">
        <transition name="fade-slide" mode="out-in">
          <component :is="Component" :key="route.path" />
        </transition>
      </router-view>
    </main>
    <FeedbackHost />
  </div>
</template>

<script>
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import FeedbackHost from './components/FeedbackHost.vue'
const AppHeader = defineAsyncComponent(() => import('./components/AppHeader.vue'))
export default {
  components: { FeedbackHost, AppHeader },
  setup() {
    const route = useRoute()
    const showHeader = computed(() => Boolean(route.meta.header))
    return { route, showHeader }
  }
}
</script>

<style>
#app {
  font-family: inherit;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: center;
  color: var(--text-main);
  min-height: 100vh;
  background-color: var(--bg-page);
}

/* 全局按钮样式 */
.btn {
  padding: 10px 20px;
  border-radius: var(--radius-sm);
  border: none;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.3s ease;
}

.btn-primary {
  background-color: var(--primary);
  color: var(--text-on-primary);
}

.btn-primary:hover {
  background-color: var(--primary-3);
}

.btn-secondary {
  background-color: var(--paper-card);
  color: var(--primary);
  border: 1px solid var(--primary);
}

.btn-secondary:hover {
  background-color: var(--paper-sunken);
}

/* 表单样式 */
.form-group {
  margin-bottom: 20px;
  text-align: left;
}

.form-label {
  display: block;
  margin-bottom: 8px;
  font-weight: bold;
}

.form-input {
  box-sizing: border-box;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--paper-card);
  color: var(--text-main);
  font-size: 16px;
}

.form-input:focus {
  border-color: var(--primary);
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* 卡片样式：宣纸底 + 墨色描边，不投影 */
.demo-notice {
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  background: var(--paper-sunken);
  border-left: 2px solid var(--gold);
  color: var(--text-secondary);
  line-height: 1.6;
  text-align: left;
}

.card {
  background: var(--paper-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 24px;
  margin: 20px auto;
  max-width: 800px;
}

/* 导航按钮容器 */
.nav-container {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 20px;
  margin-top: 40px;
}

</style>
