// GitHub Pages 子路径部署时，上游源码里写死的绝对素材路径（/win7/...、/icons/... 等）
// 不会被 Vite 的 --base 改写（那只处理打包资源和 CSS url()），线上会全部 404。
// 这里在应用挂载前安装一层运行时改写：凡是命中 public 素材目录的根绝对路径，
// 自动补上部署前缀。舞台 iframe 加载同一 bundle，同样生效。本地根路径部署时 BASE 为空，直接跳过。

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

// public/ 下保留的素材目录（已裁掉的 iphone/macos/galgame/stories 等不列，请求它们本就该 404）
const ASSET_DIRS = new Set([
  '360safe', 'icons', 'meitu', 'qq2010', 'qqmusic', 'qqplayer', 'sogou',
  'sounds', 'thunder5', 'wallpapers', 'web2010', 'win7', 'fonts',
]);
const ASSET_FILES = new Set([
  'favicon.png', 'apple-touch-icon.png', 'screenlife.svg', 'env-config.js',
]);

export function rewriteAssetUrl(url: string): string {
  if (!BASE || typeof url !== 'string') return url;
  if (!url.startsWith('/') || url.startsWith('//')) return url;
  if (url === BASE || url.startsWith(`${BASE}/`)) return url;
  const first = url.slice(1).split(/[/?#]/, 1)[0];
  if (ASSET_DIRS.has(first) || ASSET_FILES.has(first)) return BASE + url;
  return url;
}

function rewriteCssUrls(value: string): string {
  if (!BASE || typeof value !== 'string' || !value.includes('url(')) return value;
  return value.replace(/url\((['"]?)(\/[^)'"]+)\1\)/g, (whole, quote: string, path: string) => {
    const rewritten = rewriteAssetUrl(path);
    return rewritten === path ? whole : `url(${quote}${rewritten}${quote})`;
  });
}

function patchSrcSetter(proto: object, prop: string) {
  const desc = Object.getOwnPropertyDescriptor(proto, prop);
  if (!desc?.set || !desc.get || desc.configurable === false) return;
  Object.defineProperty(proto, prop, {
    ...desc,
    set(value: string) {
      desc.set!.call(this, typeof value === 'string' ? rewriteAssetUrl(value) : value);
    },
  });
}

export function installAssetBaseRewrite() {
  if (!BASE || typeof window === 'undefined') return;
  const w = window as unknown as { __assetBaseInstalled?: boolean };
  if (w.__assetBaseInstalled) return;
  w.__assetBaseInstalled = true;

  // <img>/<audio>/<video>/<source>/<link>/<script> 的 src/href 属性赋值（React 走这条）
  patchSrcSetter(HTMLImageElement.prototype, 'src');
  patchSrcSetter(HTMLMediaElement.prototype, 'src');
  patchSrcSetter(HTMLSourceElement.prototype, 'src');
  patchSrcSetter(HTMLLinkElement.prototype, 'href');
  patchSrcSetter(HTMLScriptElement.prototype, 'src');
  patchSrcSetter(HTMLVideoElement.prototype, 'poster');

  // setAttribute('src'|'href'|'poster', ...)
  const originalSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name: string, value: string) {
    const lower = name.toLowerCase();
    const next = (lower === 'src' || lower === 'href' || lower === 'poster')
      ? rewriteAssetUrl(value)
      : lower === 'style' ? rewriteCssUrls(value) : value;
    return originalSetAttribute.call(this, name, next);
  };

  // 内联样式 background-image 等（React style prop 直接赋值 CSSStyleDeclaration 属性）
  const styleProto = CSSStyleDeclaration.prototype as unknown as Record<string, unknown>;
  for (const prop of ['backgroundImage', 'background', 'listStyleImage', 'content', 'cursor', 'maskImage', 'webkitMaskImage']) {
    const desc = Object.getOwnPropertyDescriptor(styleProto, prop);
    if (!desc?.set || !desc.get || desc.configurable === false) continue;
    Object.defineProperty(styleProto, prop, {
      ...desc,
      set(value: string) {
        desc.set!.call(this, typeof value === 'string' ? rewriteCssUrls(value) : value);
      },
    });
  }
  const originalSetProperty = CSSStyleDeclaration.prototype.setProperty;
  CSSStyleDeclaration.prototype.setProperty = function (property: string, value: string | null, priority?: string) {
    return originalSetProperty.call(this, property, value == null ? value : rewriteCssUrls(value), priority);
  };
  const cssTextDesc = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'cssText');
  if (cssTextDesc?.set && cssTextDesc.get && cssTextDesc.configurable !== false) {
    Object.defineProperty(CSSStyleDeclaration.prototype, 'cssText', {
      ...cssTextDesc,
      set(value: string) {
        cssTextDesc.set!.call(this, typeof value === 'string' ? rewriteCssUrls(value) : value);
      },
    });
  }

  // fetch / XHR（音效、素材清单等）
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') return originalFetch(rewriteAssetUrl(input), init);
    if (input instanceof URL) return originalFetch(new URL(rewriteAssetUrl(input.pathname + input.search), input.origin), init);
    return originalFetch(input, init);
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
    const next = typeof url === 'string' ? rewriteAssetUrl(url) : url;
    return (originalOpen as (...args: unknown[]) => void).call(this, method, next, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  // new Audio('/sounds/...') 构造器内部设 src，不走 JS setter，单独包一层
  const OriginalAudio = window.Audio;
  const PatchedAudio = function (src?: string) {
    return new OriginalAudio(src ? rewriteAssetUrl(src) : src);
  } as unknown as typeof Audio;
  PatchedAudio.prototype = OriginalAudio.prototype;
  window.Audio = PatchedAudio;

  // 兜底：已插入 DOM 的破图/背景（例如 innerHTML 拼出来的 img）
  const fixElement = (el: Element) => {
    if (el instanceof HTMLImageElement) {
      const src = el.getAttribute('src');
      if (src && rewriteAssetUrl(src) !== src) el.src = src;
    }
    const style = el.getAttribute?.('style');
    if (style && rewriteCssUrls(style) !== style) el.setAttribute('style', style);
  };
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (node instanceof Element) {
          fixElement(node);
          node.querySelectorAll?.('img,[style]').forEach(fixElement);
        }
      });
    }
  });
  const startObserving = () => {
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) startObserving();
  else document.addEventListener('DOMContentLoaded', startObserving, { once: true });
}
