import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { modalFocus } from '../../src/directives/modalFocus.js';
import { routerKey } from 'vue-router';

// 已迁移到 src/domains/<域>/ 的页面登记在此，其余页面仍在 src/views/。
// 新增域时只需登记一次；测试代码继续按页面名调用，不感知物理路径。
const DOMAIN_VIEWS = {
  SoundscapeView: 'soundscape',
  SoundRouteView: 'soundscape',
  TimeMailView: 'timel'
};

/** 域页面统一放在 src/domains/<域>/views/ 下；旧页面仍在 src/views/。 */
const DOMAIN_VIEW_SUBDIR = 'views';

// 编译真实 SFC，不复制页面逻辑，也不需要浏览器或新增测试依赖。
export async function loadView(name) {
  const domain = DOMAIN_VIEWS[name];
  return loadComponent(domain ? `domains/${domain}/${DOMAIN_VIEW_SUBDIR}/${name}.vue` : `views/${name}.vue`);
}

export async function loadComponent(path) {
  const url = new URL(`../../src/${path}`, import.meta.url);
  return (await import(await compileVueModule(url))).default;
}

const ICON_PREFIX = /^~icons\//;
const ICON_STUB = 'data:text/javascript;base64,'
  + Buffer.from(`import { defineComponent } from ${JSON.stringify(import.meta.resolve('vue'))}; export default defineComponent({ name: "IconStub", render() { return null; } });`).toString('base64');

async function compileVueModule(url) {
  const name = url.pathname;
  const source = await readFile(url, 'utf8');
  const { descriptor, errors } = parse(source, { filename: url.pathname });
  if (errors.length) throw errors[0];
  const script = compileScript(descriptor, { id: name, genDefaultAs: '__component' });
  const template = compileTemplate({
    source: descriptor.template.content,
    filename: url.pathname,
    id: name,
    ssr: true,
    ssrCssVars: [],
    compilerOptions: descriptor.scriptSetup ? { bindingMetadata: script.bindings } : {}
  });
  if (template.errors.length) throw template.errors[0];
  const code = `${script.content}\n${template.code}\n__component.ssrRender = ssrRender;\nexport default __component;`;
  let resolved = code;
  for (const match of code.matchAll(/(from\s+)(['"])([^'"]+)\2/g)) {
    const [, prefix, quote, specifier] = match;
    let target;
    if (specifier.startsWith('.')) {
      target = new URL(specifier, url);
      if (!existsSync(target) && existsSync(new URL(`${target.href}.js`))) target = new URL(`${target.href}.js`);
      target = target.pathname.endsWith('.vue') ? await compileVueModule(target) : target.href;
    } else if (ICON_PREFIX.test(specifier)) {
      // unplugin-icons 的虚拟模块只在构建期存在，测试里换成占位组件（不渲染任何图形）。
      target = ICON_STUB;
    } else {
      target = import.meta.resolve(specifier);
    }
    resolved = resolved.replace(match[0], `${prefix}${quote}${target}${quote}`);
  }
  resolved += `\n//# sourceURL=${url.href}?compiled-test`;
  return `data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`;
}

export async function createViewState(component, plugins = []) {
  let state;
  const app = createSSRApp({
    setup() {
      // 兼容 <script setup> 编译出的 setup(props, { expose }) 签名。
      state = component.setup({}, { expose: () => {}, emit: () => {}, attrs: {}, slots: {} });
      return () => null;
    }
  });
  app.provide(routerKey, { push: async () => {}, replace: async () => {} });
  app.directive('modal-focus',modalFocus);
  plugins.forEach(plugin => app.use(plugin));
  await renderToString(app);
  return state;
}

export async function createOptionsView(component, plugins = []) {
  let instance;
  const app = createSSRApp({ ...component, ssrRender: undefined, render: () => null });
  app.directive('modal-focus',modalFocus);
  plugins.forEach(plugin => app.use(plugin));
  app.mixin({ created() { instance = this; } });
  await renderToString(app);
  return instance;
}

export async function renderView(component, state, plugins = []) {
  const app = createSSRApp({ ...component, setup: () => state });
  app.directive('modal-focus',modalFocus);
  plugins.forEach(plugin => app.use(plugin));
  app.component('font-awesome-icon', { render: () => null });
  return renderToString(app);
}
