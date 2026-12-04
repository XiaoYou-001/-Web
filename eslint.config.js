import js from '@eslint/js';
import pluginVue from 'eslint-plugin-vue';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';
import { ELEMENTS, FILE_ELEMENTS, POLICIES } from './scripts/arch-rules.mjs';
export default [
  js.configs.recommended,

  // Vue 基本检查：只报告错误，不报告缩进/属性顺序等样式类警告
  ...pluginVue.configs['flat/essential'],

  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser
      },
      ecmaVersion: 'latest',
      sourceType: 'module'
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-console': 'off',
      'no-undef': 'error',
      'eqeqeq': ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'warn'
    }
  },

  {
    files: ['**/*.vue'],
    languageOptions: {
      globals: {
        ...globals.browser
      },
      ecmaVersion: 'latest',
      sourceType: 'module'
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/no-v-html': 'warn',
      'vue/require-default-prop': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }]
    }
  },

  // 架构边界：分层与依赖策略定义在 scripts/arch-rules.mjs，
  // 与 tests/architecture.test.js 共用同一份数据，杜绝"文档/lint/测试"三方漂移。
  {
    files: ['src/**/*.{js,vue}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': ELEMENTS,
      'boundaries/files': FILE_ELEMENTS
    },
    rules: {
      'boundaries/dependencies': ['error', { default: 'disallow', policies: POLICIES }]
    }
  },

  // 共享可变草稿：工作台与其子组件读写的是父组件同一份 route 草稿对象。
  // 写回云端行程后要立刻反映到父组件的 draft，用 emit 往返会多一次回环，
  // 因此这里是有意直接改写 props.route，而不是漏改的 bug。
  {
    files: [
      'src/components/TravelWorkbench.vue',
      'src/components/TravelCollaboration.vue',
      'src/components/TodayItinerary.vue'
    ],
    rules: {
      'vue/no-mutating-props': 'off'
    }
  },

  {
    files: ['server/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      globals: {
        ...globals.node
      }
    },
    rules: {
      'no-console': 'off'
    }
  },

  {
    ignores: [
      'dist/',
      'node_modules/',
      'logs/',
      'deploy/travel-images.tar',
      '*.local',
      '**/*.local.js',
      '**/*.local.vue',
      '.travel-shares/',
      'coverage/',
      'scripts/',
      'deploy/'
    ]
  }
];
