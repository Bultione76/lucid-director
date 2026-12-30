import { lazy, type ComponentType } from 'react';
import type { StageId, StageProps } from './registry';
import type { OfflineStage } from '../director/offlineStage';

interface StageRuntime {
  View: ComponentType<StageProps>;
  prepareOffline?(root: HTMLElement): Promise<OfflineStage>;
}

// 瘦身版只保留 Win7 舞台运行时。
export const runtimes: Record<StageId, StageRuntime> = {
  win7: {
    View: lazy(() => import('./win7/Win7Stage')),
    async prepareOffline(root) {
      const [{ createOfflineStage }, { soundEngine }] = await Promise.all([
        import('../director/offlineStage'), import('./win7/utils/sound'),
      ]);
      return createOfflineStage(root, soundEngine);
    },
  },
};
