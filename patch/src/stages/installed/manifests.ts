import { win7 } from '../win7/manifest.ts';

// 瘦身版只保留 Win7 舞台：galgame/iphone/macos 舞台不再打包。
export const listings = [win7] as const;
export const productions = [win7] as const;
export const defaultStage = win7;
export const bundledStoryStage = win7;
