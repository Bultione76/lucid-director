import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { STUDIO_PATH } from './director/stageApi';
import { resolveStage } from './stages/registry';
import { runtimes } from './stages/runtime';
import { installAssetBaseRewrite } from './assetBase';

// Pages 子路径下补素材路径前缀，必须在挂载（舞台渲染）之前
installAssetBaseRewrite();

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const rawPath = window.location.pathname.replace(/\/+$/, '');
const path = (BASE && rawPath.startsWith(BASE) ? rawPath.slice(BASE.length) : rawPath) || '/';
const params = new URLSearchParams(location.search);
const stage = resolveStage(path, params);

// 瘦身版入口：只保留导演台（电脑版/手机版）与 Win7 舞台。
// 入戏的 AI 对话、作品集、登录、支持页等模块不再打包。
const DesktopDirector = lazy(() => import('./desktop/DesktopDirector'));
const MobileDirector = lazy(() => import('./mobile/MobileDirector'));

function Root() {
  if (stage) {
    const View = runtimes[stage.id].View;
    return <View mode={stage.mode} />;
  }
  const narrow = window.matchMedia('(max-width: 820px)').matches;
  if (path === '/mobile' || narrow) return <MobileDirector />;
  // 宽屏根路径与 /studio 直达新电脑版导演台，跳过 AI 对话层
  void STUDIO_PATH;
  return <DesktopDirector />;
}

async function mount() {
  const root = document.getElementById('root')!;
  if (window.parent !== window && stage?.mode === 'offline-export') {
    const prepare = runtimes[stage.id].prepareOffline;
    if (!prepare) throw new Error('该舞台暂不支持浏览器导出');
    window.__LUCID_OFFLINE_STAGE__ = await prepare(root);
  }
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <Suspense fallback={null}><Root /></Suspense>
    </React.StrictMode>,
  );
}
void mount();
