<template>
  <header class="app-header">
    <div class="header-inner">
      <router-link to="/" class="brand">
        <span class="brand-logo">✈️</span>
        <span class="brand-name">智绘旅游</span>
      </router-link>

      <nav class="main-nav" aria-label="主导航">
        <router-link
          v-for="item in navItems"
          :key="item.name"
          :to="{ name: item.name }"
          :aria-label="item.label"
          :aria-current="isActive(item.name) ? 'page' : undefined"
          class="nav-link"
          :class="{ active: isActive(item.name) }"
        >
          <component :is="item.icon" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="header-actions">
        <template v-if="auth.isAuthenticated">
          <router-link to="/profile" class="user-chip" title="个人中心">
            <app-image
              :src="auth.user?.avatar"
              alt="用户头像"
              class="user-avatar"
              kind="avatar"
              loading="lazy"
            />
            <span class="user-name">{{ auth.user?.nickname || '用户' }}</span>
          </router-link>
          <button class="logout-btn" @click="logout" title="退出登录">
            <LogOut aria-hidden="true" />
            <span>退出</span>
          </button>
        </template>
        <template v-else>
          <router-link to="/login" class="btn-link">登录</router-link>
          <router-link to="/register" class="btn-link btn-register">注册</router-link>
        </template>
      </div>
    </div>
  </header>
</template>

<script>
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth.js'
import AppImage from '../shared/ui/AppImage.js'
import MapPin from '~icons/lucide/map-pin'
import Utensils from '~icons/lucide/utensils'
import Map from '~icons/lucide/map'
import NotebookPen from '~icons/lucide/notebook-pen'
import AudioLines from '~icons/lucide/audio-lines'
import MailOpen from '~icons/lucide/mail-open'
import MessagesSquare from '~icons/lucide/messages-square'
import UserRound from '~icons/lucide/user-round'
import Sparkles from '~icons/lucide/sparkles'
import LogOut from '~icons/lucide/log-out'

export default {
  name: 'AppHeader',
  components: { AppImage, LogOut },
  setup() {
    const route = useRoute()
    const router = useRouter()
    const auth = useAuthStore()

    const navItems = [
      { name: 'attractions', label: '发现', icon: MapPin },
      { name: 'food', label: '美食', icon: Utensils },
      { name: 'routes', label: '我的旅行', icon: Map },
      { name: 'journal', label: '手账', icon: NotebookPen },
      { name: 'soundscape', label: '声景', icon: AudioLines },
      { name: 'timel', label: '信笺', icon: MailOpen },
      { name: 'chat', label: '聊天室', icon: MessagesSquare },
      { name: 'profile', label: '我的', icon: UserRound },
      { name: 'customer-service', label: '旅行助手', icon: Sparkles }
    ]

    const isActive = (name) => route.name === name || (name === 'routes' && route.name === 'route-detail')

    const logout = () => {
      auth.logout()
      router.replace('/login')
    }

    return { auth, navItems, isActive, logout }
  }
}
</script>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 500;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.header-inner {
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 20px;
  height: 62px;
  display: flex;
  align-items: center;
  gap: 24px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  color: var(--text-main);
  text-decoration: none;
}

.brand-logo {
  font-size: 24px;
}

.brand-name {
  font-size: 18px;
  font-weight: 700;
  background: var(--gradient-primary);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.main-nav {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  overflow-x: auto;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 14px;
  text-decoration: none;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.nav-link:hover {
  background: #f1f4ff;
  color: var(--primary);
}

.nav-link.active {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: 0 2px 8px rgba(102, 126, 234, 0.35);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: var(--text-main);
  padding: 4px 8px;
  border-radius: var(--radius-lg);
  transition: background 0.2s;
}

.user-chip:hover {
  background: #f1f4ff;
}

.user-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--primary-2);
}

.user-name {
  max-width: 90px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
}

.logout-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: #fff;
  color: var(--text-secondary);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.logout-btn:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.btn-link {
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  font-size: 14px;
  text-decoration: none;
}

.btn-register {
  background: var(--gradient-primary);
  color: #fff;
}

/* 移动端适配 */
@media (max-width: 768px) {
  .header-inner { flex-wrap: wrap; height: auto; padding-block: 8px; }
  .main-nav { order: 3; flex-basis: 100%; padding: 4px 0; display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); }
  .header-actions { margin-left: auto; }
  .header-inner { gap: 12px; padding: 0 12px; }
  .brand-name { display: none; }
  .user-name { display: none; }
  .nav-link span { display: inline; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  /* 扩大移动端导航/按钮点击区域（≥ 40px 触控目标） */
  .nav-link {
    padding: 8px 2px;
    min-width: 0;
    min-height: 44px;
    flex-direction: column;
    gap: 4px;
    justify-content: center;
  }
  .header-actions { gap: 8px; }
  .logout-btn span { display: none; }
  .logout-btn {
    padding: 10px 12px;
    min-width: 40px;
    min-height: 40px;
    justify-content: center;
  }
  .btn-link {
    padding: 10px 14px;
    min-height: 40px;
    display: inline-flex;
    align-items: center;
  }
  .user-chip {
    padding: 6px;
    min-height: 40px;
    min-width: 40px;
    justify-content: center;
  }
  .main-nav { gap: 2px; }
}
</style>
