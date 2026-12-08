<template>
  <section class="feedback-stack" aria-label="操作提示">
    <div v-for="notice in notices" :key="notice.id" :class="['feedback-notice', `feedback-${notice.type}`]"
      :role="notice.type === 'error' ? 'alert' : 'status'" aria-atomic="true">
      <span class="feedback-kind">{{ labels[notice.type] }}</span>
      <span>{{ notice.message }}</span>
      <button type="button" class="feedback-action" v-if="notice.actionLabel" @click="fireAction(notice)">{{ notice.actionLabel }}</button>
      <button type="button" aria-label="关闭提示" @click="feedback.dismiss(notice.id)">×</button>
    </div>
  </section>
  <dialog v-if="confirmation" ref="dialog" class="feedback-dialog" role="alertdialog"
    aria-modal="true" aria-labelledby="feedback-title" aria-describedby="feedback-description"
    @cancel.prevent="feedback.settleConfirmation(false)" @keydown.tab="trapFocus">
    <h2 id="feedback-title">{{ confirmation.title }}</h2>
    <p id="feedback-description">{{ confirmation.message }}</p>
    <div class="feedback-actions">
      <button ref="cancelButton" type="button" autofocus @click="feedback.settleConfirmation(false)">取消</button>
      <button ref="confirmButton" type="button" :class="{ 'feedback-danger': confirmation.danger }" @click="feedback.settleConfirmation(true)">
        {{ confirmation.confirmLabel }}
      </button>
    </div>
  </dialog>
</template>

<script>
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { feedback } from '../services/feedbackService.js'

export default {
  setup() {
    const dialog = ref(null), cancelButton = ref(null), confirmButton = ref(null)
    const route = useRoute()
    let previousFocus = null, disposed = false
    function trapFocus(event) {
      if (event.shiftKey && document.activeElement === cancelButton.value) {
        event.preventDefault()
        confirmButton.value?.focus()
      } else if (!event.shiftKey && document.activeElement === confirmButton.value) {
        event.preventDefault()
        cancelButton.value?.focus()
      }
    }
    function fireAction(notice) {
      try { notice.onAction && notice.onAction() } finally { feedback.dismiss(notice.id) }
    }
    watch(feedback.confirmation, async value => {
      if (value) previousFocus = document.activeElement
      await nextTick()
      if (disposed) return
      if (value && feedback.confirmation.value === value && dialog.value) {
        dialog.value.showModal()
        cancelButton.value?.focus()
      } else if (!feedback.confirmation.value && previousFocus?.isConnected) {
        previousFocus.focus()
        previousFocus = null
      }
    }, { flush: 'post' })
    // 跳转后不保留上一页尚未确认的动作；成功提示可跨页面显示。
    watch(() => route.fullPath, () => feedback.settleConfirmation(false))
    onBeforeUnmount(() => { disposed = true; feedback.reset() })
    return { feedback, notices: feedback.notices, confirmation: feedback.confirmation, dialog, cancelButton, confirmButton, trapFocus, fireAction,
      labels: { success: '成功', error: '错误', info: '提示', warning: '注意' } }
  }
}
</script>

<style>
/* 全局提示层：改用宣纸设计令牌，与站内其余表面同色系（不再另立一套蓝灰）。
   字号、间距与按钮尺寸参照 .paper-btn / .ui-control，close 按钮补足 44px 触控目标。 */
.feedback-stack { position: fixed; top: 18px; right: 18px; z-index: 10000; width: min(400px, calc(100vw - 36px)); display: grid; gap: 10px; pointer-events: none; text-align: left; }
.feedback-notice { display: flex; align-items: flex-start; gap: 10px; padding: 12px 10px 12px 14px; border: 1px solid var(--border-strong); border-left: 3px solid var(--primary); border-radius: var(--radius-sm); background: var(--paper-card); color: var(--text-main); box-shadow: 0 6px 24px rgba(25, 56, 44, .18); pointer-events: auto; overflow-wrap: anywhere; }
.feedback-kind { flex-shrink: 0; font-weight: 700; color: var(--primary); }
.feedback-notice > span:nth-child(2) { flex: 1; min-width: 0; line-height: 1.6; }

.feedback-success { border-left-color: var(--success); } .feedback-success .feedback-kind { color: var(--success); }
.feedback-error { border-left-color: var(--danger); } .feedback-error .feedback-kind { color: var(--danger); }
.feedback-warning { border-left-color: var(--warning); } .feedback-warning .feedback-kind { color: var(--warning); }

/* 关闭按钮：44×44 触控目标，× 字符图标化后仍有明确 aria-label */
.feedback-notice > button[aria-label="关闭提示"] { flex: 0 0 44px; width: 44px; height: 44px; margin: -8px -6px -8px 0; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text-secondary); font-size: 22px; line-height: 1; }
.feedback-notice > button[aria-label="关闭提示"]:hover { background: var(--paper-sunken); color: var(--text-main); }
.feedback-notice button.feedback-action { flex-shrink: 0; min-height: 36px; padding: 6px 12px; font-size: 13px; font-weight: 700; color: var(--primary); background: var(--paper-sunken); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); line-height: 1.3; white-space: nowrap; }
.feedback-notice button.feedback-action:hover { border-color: var(--primary); background: var(--paper); }

.feedback-dialog { width: min(440px, calc(100vw - 48px)); box-sizing: border-box; border: 1px solid var(--border-strong); border-radius: var(--radius); padding: 26px; color: var(--text-main); background: var(--paper-card); text-align: left; box-shadow: 0 18px 60px rgba(25, 56, 44, .32); }
.feedback-dialog::backdrop { background: rgba(25, 56, 44, .52); }
.feedback-dialog h2 { margin: 0 0 16px; font-family: var(--font-serif); font-size: 21px; }
.feedback-dialog p { margin: 0 0 24px; line-height: 1.7; overflow-wrap: anywhere; white-space: pre-line; }
.feedback-actions { display: flex; justify-content: flex-end; gap: 12px; }
.feedback-actions button { min-height: 44px; padding: 10px 18px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--paper-card); color: var(--primary); cursor: pointer; }
.feedback-actions button:hover { border-color: var(--primary); }
.feedback-actions button:last-child { background: var(--primary); border-color: var(--primary); color: var(--text-on-primary); }
.feedback-actions button:last-child:hover { background: var(--primary-3); border-color: var(--primary-3); }
.feedback-actions button.feedback-danger { background: var(--danger); border-color: var(--danger); color: var(--paper-card); }
.feedback-actions button:focus-visible, .feedback-notice button:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; }

/* 字段级错误：色 + 前置符号双重提示，不只靠颜色 */
.field-error, .form-error { color: var(--danger); font-size: 14px; line-height: 1.5; text-align: left; }
.field-error { margin: 6px 0 0; }
.form-error { padding: 10px 12px; border-radius: var(--radius-sm); background: var(--paper-sunken); border-left: 2px solid var(--danger); }
input[aria-invalid="true"] { border-color: var(--danger); }
</style>
