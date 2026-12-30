import { win7Production } from '../win7/production.ts';

// 瘦身版只保留 Win7 制作适配器（导出 MP4 走它）。
export const productionAdapters = [win7Production] as const;
