<template>
  <div class="register-container">
    <div class="register-brand">
      <div class="brand-logo" aria-hidden="true">◈</div>
      <h1>第零经线（Meridion Zero）</h1>
      <p class="brand-slogan">加入我们，智行未来</p>
    </div>
    <div class="card">
      <h2 class="register-title">创建账号</h2>
      <p class="register-subtitle">当前为本地演示，账号仅保存在此浏览器，请勿使用真实密码。</p>
      
      <form ref="accountForm" class="tab-content" novalidate @submit.prevent="register">
        <div class="form-group">
          <label for="register-phone" class="form-label">手机号</label>
          <input 
            v-model="phone"
            id="register-phone"
            :aria-invalid="Boolean(fieldErrors.phone)"
            :aria-describedby="fieldErrors.phone ? 'register-phone-error' : undefined"
            @input="clearFieldError('phone')"
            autocomplete="tel"
            type="tel" 
            class="form-input" 
            placeholder="请输入手机号"
          >
          <p v-if="fieldErrors.phone" id="register-phone-error" class="field-error">{{ fieldErrors.phone }}</p>
        </div>
        
        <div class="form-group">
          <label for="register-password" class="form-label">设置密码</label>
          <input 
            v-model="password"
            id="register-password"
            :aria-invalid="Boolean(fieldErrors.password)"
            :aria-describedby="fieldErrors.password ? 'register-password-error' : undefined"
            @input="clearFieldError('password')"
            autocomplete="new-password"
            type="password" 
            class="form-input" 
            placeholder="请设置6-20位密码"
          >
          <p v-if="fieldErrors.password" id="register-password-error" class="field-error">{{ fieldErrors.password }}</p>
        </div>
        
        <div class="form-group">
          <label for="register-confirmPassword" class="form-label">确认密码</label>
          <input 
            v-model="confirmPassword"
            id="register-confirmPassword"
            :aria-invalid="Boolean(fieldErrors.confirmPassword)"
            :aria-describedby="fieldErrors.confirmPassword ? 'register-confirmPassword-error' : undefined"
            @input="clearFieldError('confirmPassword')"
            autocomplete="new-password"
            type="password" 
            class="form-input" 
            placeholder="请再次输入密码"
          >
          <p v-if="fieldErrors.confirmPassword" id="register-confirmPassword-error" class="field-error">{{ fieldErrors.confirmPassword }}</p>
        </div>
        
        <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
        <!-- 可聚焦错误摘要：提交失败时把焦点移到标题，读屏能立刻读到问题数量并逐条跳转 -->
        <div v-if="errorSummary.length" ref="errorSummary" class="form-error-summary" role="alert" tabindex="-1" aria-labelledby="register-error-title">
          <h3 id="register-error-title">请先处理 {{ errorSummary.length }} 处问题</h3>
          <ul>
            <li v-for="item in errorSummary" :key="item.field"><a :href="'#' + item.fieldId">{{ item.message }}</a></li>
          </ul>
        </div>
        <button type="submit" class="btn btn-primary">注册</button>
      </form>
      
      <div class="footer">
        <router-link to="/">返回首页</router-link> · 已有账号？<router-link :to="{path: '/login', query: $route.query.redirect ? {redirect: $route.query.redirect} : {}}">立即登录</router-link>
      </div>
    </div>
  </div>
</template>

<script>
import { validateAccountFields } from '../utils/validation.js'
import { useFeedback } from '../composables/useFeedback.js'
import { registerUser } from '../services/authService'

export default {
  name: 'RegisterView',
  setup() { return { feedback: useFeedback() } },
  data() {
    return {
      fieldErrors: {},
      formError: '',
      phone: '',
      password: '',
      confirmPassword: ''
    }
  },
  computed: {
    // 错误摘要条目：字段 → 输入框 id，供摘要里的锚点直接跳回对应输入
    errorSummary() {
      const ids = { phone: 'register-phone', password: 'register-password', confirmPassword: 'register-confirmPassword' }
      return Object.entries(this.fieldErrors || {})
        .filter(([, message]) => Boolean(message))
        .map(([field, message]) => ({ field, message, fieldId: ids[field] || field }))
    }
  },
  methods: {
    clearFieldError(field) {
      delete this.fieldErrors[field]
      if (field === 'password') delete this.fieldErrors.confirmPassword
      this.formError = ''
    },
    register() {
      this.formError = ''
      this.fieldErrors = validateAccountFields(this, { registration: true })
      if (Object.keys(this.fieldErrors).length) {
        // 先把焦点移到错误摘要（读屏播报条目），摘要里的链接再逐条跳到输入框
        this.$nextTick(() => {
          const summary = this.$refs.errorSummary
          if (summary) { summary.focus(); return }
          this.$refs.accountForm?.querySelector('[aria-invalid="true"]')?.focus()
        })
        return
      }
      try {
        const result = registerUser(this.phone.trim(), this.password)
        if (result.success) {
          this.feedback.success('注册成功，请登录。')
          this.$router.push(this.$route?.query?.redirect ? {path:'/login',query:{redirect:this.$route.query.redirect}} : '/login')
        } else this.formError = result.message
      } catch {
        this.formError = '注册失败，请稍后重试'
      }
    }
  }
}
</script>

<style scoped>
.register-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  background: linear-gradient(110deg, #13372fe8, #17372cb8), url('/images/web/attr-4.webp') center / cover;
  position: relative;
  overflow: hidden;
}

/* 背景装饰光斑 */
.register-brand {
  text-align: center;
  color: #fffef9;
  margin-bottom: 12px;
  position: relative;
  z-index: 1;
}

.brand-logo {
  font-size: 22px;
  line-height: 1;
  color: var(--gold);
  margin-bottom: 10px;
  filter: none;
}

.register-brand h1 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 34px;
  color: #fffef9;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
  letter-spacing: 2px;
}

.brand-slogan {
  margin: 6px 0 0;
  font-size: 15px;
  opacity: 0.92;
  letter-spacing: 3px;
}

/* 注册卡片：与登录页同一套宣纸卡（此前是白底毛玻璃 + 重投影，两页观感割裂） */
.register-container .card {
  width: 100%;
  max-width: 500px;
  margin: 0;
  background: var(--paper-card);
  border: 1px solid var(--border-strong);
  border-top: 3px solid var(--gold);
  border-radius: var(--radius);
  backdrop-filter: none;
  box-shadow: none;
  padding: 28px 30px;
  position: relative;
  z-index: 1;
}

.register-title {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  color: var(--text-main);
  text-align: center;
}

.register-subtitle {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--text-muted);
  text-align: center;
}

.tabs {
  display: flex;
  margin: 20px 0;
  border-bottom: 1px solid #e2ded0;
}

.tabs button {
  flex: 1;
  padding: 12px;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 16px;
  position: relative;
}

.tabs button.active {
  font-weight: bold;
  color: var(--primary);
}

.tabs button.active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  height: 3px;
  background-color: var(--primary);
}

.tab-content {
  padding: 20px 0;
}

.code-input {
  display: flex;
  gap: 10px;
}

.send-code-btn {
  min-width: 120px;
}

.footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  font-size: 13.5px;
  color: var(--text-secondary);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 8px;
}

.footer a {
  color: var(--primary);
  text-decoration: none;
  min-height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  transition: border-color .18s ease, background .18s ease;
}

.footer a:hover {
  border-color: var(--primary);
  background: var(--paper-sunken);
  color: var(--primary-3);
}

/* 错误摘要（两页共用）：纸面底 + 危险色左边线，可聚焦 */
.form-error-summary {
  margin: 0 0 16px;
  padding: 12px 14px;
  border: 1px solid var(--border-strong);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-sm);
  background: var(--paper-sunken);
  text-align: left;
}

.form-error-summary h3 {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  color: var(--danger);
}

.form-error-summary ul {
  margin: 0;
  padding-left: 18px;
  font-size: 13.5px;
  line-height: 1.7;
}

.form-error-summary a {
  color: var(--danger);
  text-underline-offset: 2px;
}
</style>
