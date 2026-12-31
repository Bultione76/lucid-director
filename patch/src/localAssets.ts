/**
 * 本地素材库：用户在导演台导入的图片只存本机浏览器 localStorage，
 * 不上传、不进公开仓库。剧本里用 asset:素材名 引用（如 asset:检修单），
 * 播放时由 DirectorEngine 解析为 data URL。
 */

export interface LocalAsset {
  name: string;
  dataUrl: string;
  size: number;
  addedAt: number;
}

const KEY = 'lucid-local-assets-v1';

export function loadLocalAssets(): LocalAsset[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as LocalAsset[];
    return Array.isArray(list) ? list.filter(a => a && a.name && a.dataUrl) : [];
  } catch {
    return [];
  }
}

function saveLocalAssets(list: LocalAsset[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** 素材名归一：去掉扩展名与空白，引用时 asset:检修单 / asset:检修单.jpg 都能对上 */
export function assetKey(name: string): string {
  return name.trim().replace(/\.[a-z0-9]+$/i, '').trim();
}

export async function importLocalAssetFiles(files: FileList | File[]): Promise<{ added: string[]; failed: string[] }> {
  const added: string[] = [];
  const failed: string[] = [];
  const list = loadLocalAssets();
  for (const file of Array.from(files)) {
    if (!file.type.startsWith('image/')) { failed.push(file.name); continue; }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const name = assetKey(file.name) || file.name;
      const idx = list.findIndex(a => assetKey(a.name) === name);
      const entry: LocalAsset = { name, dataUrl, size: file.size, addedAt: Date.now() };
      if (idx >= 0) list[idx] = entry; else list.push(entry);
      saveLocalAssets(list);
      added.push(name);
    } catch {
      // 多半是 localStorage 配额满
      failed.push(file.name);
    }
  }
  return { added, failed };
}

export function deleteLocalAsset(name: string) {
  saveLocalAssets(loadLocalAssets().filter(a => a.name !== name));
}

/** asset:名字 → 本地 data URL；没导入过返回 undefined（调用方决定占位） */
export function resolveLocalAssetRef(ref: string): string | undefined {
  if (!ref.startsWith('asset:')) return undefined;
  const wanted = assetKey(ref.slice('asset:'.length));
  if (!wanted) return undefined;
  const hit = loadLocalAssets().find(a => assetKey(a.name) === wanted);
  return hit?.dataUrl;
}
