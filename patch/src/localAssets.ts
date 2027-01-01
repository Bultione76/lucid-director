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

/** 素材名归一：去掉扩展名、所有空白（含全角）并转小写，asset:检修单 / 检修单.jpg / 带空格都能对上 */
export function assetKey(name: string): string {
  return name.trim().replace(/\.[a-z0-9]+$/i, '').replace(/[\s\u3000]+/g, '').toLowerCase();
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

const ASSET_REF_RE = /asset:([^\s"',}\]]+)/g;

/** 剧本里引用了、但本地素材库里没有的素材名（去重，按出现顺序） */
export function missingLocalAssetRefs(script: string): string[] {
  const have = new Set(loadLocalAssets().map(a => assetKey(a.name)));
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const m of script.matchAll(ASSET_REF_RE)) {
    const key = assetKey(m[1]);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!have.has(key)) missing.push(m[1]);
  }
  return missing;
}

/**
 * 导出专用：把剧本里的 asset:素材名 换成本地素材的 data URL（只换导出副本，不动原剧本）。
 * 上游导出预检不认识 asset: 引用，会当外部媒体拦下报「先保存到素材库」，
 * 内联成 data: 后预检和逐帧播放都能直接用。没导入的引用原样保留（调用方先用 missingLocalAssetRefs 拦）。
 */
export function inlineLocalAssetRefs(script: string): string {
  return script.replace(ASSET_REF_RE, (whole, name: string) => resolveLocalAssetRef(`asset:${name}`) ?? whole);
}
