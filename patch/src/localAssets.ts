/**
 * 本地素材库：用户在导演台导入的图片/音频/视频只存本机浏览器 IndexedDB（Blob），
 * 不上传、不进公开仓库。剧本里用 asset:素材名 引用（如 asset:检修单、asset:监控回放），
 * 播放时由 DirectorEngine 同步解析为 objectURL。
 *
 * 运行时模型：启动时异步预载 IndexedDB → 内存 Map<key, objectURL>，
 * resolveLocalAssetRef 保持同步签名。模块被 import 时自动开始预载，
 * 这样舞台 iframe（与导演台同源、独立文档）也能在播放前把 Map 填好。
 * 导演台与舞台 iframe 是两个文档、两份 Map：导入/删除/改名后用
 * BroadcastChannel 通知其它文档从 IndexedDB 重新同步，避免舞台拿着旧清单。
 *
 * 不设单文件/总容量上限（用户拍板），只在素材面板显示占用；
 * 浏览器配额满时导入会失败并明确报错。
 */

export type LocalAssetKind = 'image' | 'audio' | 'video';

export interface LocalAsset {
  /** 归一化名（assetKey(name)），IndexedDB 主键 */
  key: string;
  name: string;
  kind: LocalAssetKind;
  mime: string;
  size: number;
  addedAt: number;
  /** 内存 objectURL，同步解析与面板预览都用它 */
  objectUrl: string;
  /** 兼容旧字段：现在等于 objectUrl，不再是 base64 data URL */
  dataUrl: string;
}

interface StoredAsset {
  key: string;
  name: string;
  kind: LocalAssetKind;
  mime: string;
  size: number;
  blob: Blob;
  addedAt: number;
}

interface CacheEntry extends StoredAsset {
  objectUrl: string;
}

const LEGACY_KEY = 'lucid-local-assets-v1';
const DB_NAME = 'lucid-local-assets';
const DB_VERSION = 1;
const STORE = 'assets';
const CHANNEL_NAME = 'lucid-local-assets-changed';

const cache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();
let initPromise: Promise<void> | null = null;
let channel: BroadcastChannel | null = null;

function notifyListeners() {
  for (const cb of listeners) {
    try { cb(); } catch { /* 监听方自己的问题不影响素材库 */ }
  }
}

/** 素材清单变化（预载完成/导入/删除/改名/其它文档同步）时回调，返回取消订阅函数 */
export function onLocalAssetsChanged(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** 素材名归一：去掉扩展名、所有空白（含全角）并转小写，asset:检修单 / 检修单.jpg / 带空格都能对上 */
export function assetKey(name: string): string {
  return name.trim().replace(/\.[a-z0-9]+$/i, '').replace(/[\s\u3000]+/g, '').toLowerCase();
}

function kindFromMime(mime: string): LocalAssetKind | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

// ---------- IndexedDB 薄封装 ----------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('这个浏览器不支持 IndexedDB，本地素材库用不了'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('打开素材库失败'));
    req.onblocked = () => reject(new Error('素材库被另一个页面占着，关掉其它导演台页面再试'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('素材库写入失败'));
    tx.onabort = () => reject(tx.error ?? new Error('素材库写入被中断（可能浏览器存储空间满了）'));
  });
}

async function dbGetAll(): Promise<StoredAsset[]> {
  const db = await openDb();
  try {
    return await new Promise<StoredAsset[]>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredAsset[]).filter(a => a && a.key && a.blob));
      req.onerror = () => reject(req.error ?? new Error('读取素材库失败'));
    });
  } finally {
    db.close();
  }
}

async function dbPut(record: StoredAsset): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await txDone(tx);
  } finally {
    db.close();
  }
}

async function dbDelete(key: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    await txDone(tx);
  } finally {
    db.close();
  }
}

/** 改名：删旧键+写新键同一事务，中途失败不会丢素材 */
async function dbRename(oldKey: string, record: StoredAsset): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.delete(oldKey);
    store.put(record);
    await txDone(tx);
  } finally {
    db.close();
  }
}

// ---------- 内存缓存 ----------

function setCacheEntry(record: StoredAsset) {
  const prev = cache.get(record.key);
  const objectUrl = URL.createObjectURL(record.blob);
  cache.set(record.key, { ...record, objectUrl });
  if (prev) URL.revokeObjectURL(prev.objectUrl);
}

function removeCacheEntry(key: string) {
  const prev = cache.get(key);
  if (!prev) return;
  cache.delete(key);
  URL.revokeObjectURL(prev.objectUrl);
}

/** 从 IndexedDB 全量对账到内存 Map：新增的建 objectURL，消失的 revoke，未变的保留原 URL */
async function syncCacheFromDb(): Promise<void> {
  const records = await dbGetAll();
  const seen = new Set<string>();
  for (const record of records) {
    seen.add(record.key);
    const prev = cache.get(record.key);
    const unchanged = prev
      && prev.addedAt === record.addedAt
      && prev.size === record.size
      && prev.mime === record.mime
      && prev.name === record.name;
    if (!unchanged) setCacheEntry(record);
  }
  for (const key of Array.from(cache.keys())) {
    if (!seen.has(key)) removeCacheEntry(key);
  }
}

function broadcastChanged() {
  try { channel?.postMessage('changed'); } catch { /* 通道不可用时其它文档刷新页面即可 */ }
}

function setupChannel() {
  if (channel || typeof BroadcastChannel === 'undefined') return;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = () => {
      // 其它文档（导演台/舞台 iframe）改了素材：重新对账，不再广播避免回环
      void syncCacheFromDb().then(notifyListeners).catch(() => { /* 下次播放/刷新再对 */ });
    };
  } catch {
    channel = null;
  }
}

// ---------- 旧 localStorage 图片迁移 ----------

function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = /^data:([^;,]*)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1] || 'application/octet-stream';
  try {
    if (m[2]) {
      const bin = atob(m[3]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  } catch {
    return null;
  }
}

interface LegacyAsset { name: string; dataUrl: string; size?: number; addedAt?: number }

/**
 * 首次启动把 localStorage lucid-local-assets-v1 里的旧图片迁进 IndexedDB 后清理旧键。
 * IndexedDB 里已有同名素材时以 IndexedDB 为准（更新），跳过旧的。
 * 有条目迁移失败时保留旧键，下次启动重试，不静默丢图。
 */
async function migrateLegacyAssets(): Promise<void> {
  let raw: string | null = null;
  try { raw = localStorage.getItem(LEGACY_KEY); } catch { return; }
  if (!raw) return;
  let list: LegacyAsset[] = [];
  try {
    const parsed = JSON.parse(raw) as LegacyAsset[];
    list = Array.isArray(parsed) ? parsed.filter(a => a && a.name && a.dataUrl) : [];
  } catch {
    list = [];
  }
  let allDone = true;
  for (const legacy of list) {
    const key = assetKey(legacy.name);
    if (!key || cache.has(key)) continue;
    const blob = dataUrlToBlob(legacy.dataUrl);
    if (!blob) { allDone = false; continue; }
    const record: StoredAsset = {
      key,
      name: key,
      kind: 'image',
      mime: blob.type || 'image/png',
      size: blob.size,
      blob,
      addedAt: typeof legacy.addedAt === 'number' ? legacy.addedAt : Date.now(),
    };
    try {
      await dbPut(record);
      setCacheEntry(record);
    } catch {
      allDone = false;
    }
  }
  if (allDone) {
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* 清不掉也不影响使用 */ }
  }
}

// ---------- 预载 ----------

async function doInit(): Promise<void> {
  setupChannel();
  await syncCacheFromDb();
  await migrateLegacyAssets();
  notifyListeners();
}

/**
 * 预载 IndexedDB 到内存 Map（并迁移旧 localStorage 图片）。幂等：重复调用共用同一次预载。
 * 模块 import 时已自动开始；AssetLibrary 挂载与导出前再 await 它确保清单准确。
 */
export function initLocalAssets(): Promise<void> {
  if (!initPromise) {
    initPromise = doInit().catch(err => {
      initPromise = null; // 失败后允许下次重试
      throw err;
    });
  }
  return initPromise;
}

/** initLocalAssets 的别名，语义是「确保预载完成」 */
export const ensureLocalAssets = initLocalAssets;

/** 主动从 IndexedDB 重新对账（一般不用，BroadcastChannel 会自动同步） */
export async function refreshLocalAssets(): Promise<void> {
  await initLocalAssets();
  await syncCacheFromDb();
  notifyListeners();
}

// 舞台 iframe 与导演台各自 import 本模块：自动预载，播放/解析前 Map 尽量已就绪。
// 预载完成前 resolveLocalAssetRef 返回 undefined（同步签名没法等），
// 所以面板挂载与导出前会再 await ensureLocalAssets() 兜底。
if (typeof window !== 'undefined') {
  void initLocalAssets().catch(() => { /* 面板/导出时会再报 */ });
}

// ---------- 对外同步读 ----------

/** 当前素材清单（从内存缓存读，预载完成前可能为空；按导入时间排序） */
export function loadLocalAssets(): LocalAsset[] {
  return Array.from(cache.values())
    .sort((a, b) => a.addedAt - b.addedAt)
    .map(a => ({
      key: a.key,
      name: a.name,
      kind: a.kind,
      mime: a.mime,
      size: a.size,
      addedAt: a.addedAt,
      objectUrl: a.objectUrl,
      dataUrl: a.objectUrl,
    }));
}

/** 素材总占用（字节），面板显示用；不设上限 */
export function localAssetsTotalSize(): number {
  let total = 0;
  for (const a of cache.values()) total += a.size;
  return total;
}

/** asset:名字 → 本地 objectURL；没导入过（或预载还没完成）返回 undefined（调用方决定占位） */
export function resolveLocalAssetRef(ref: string): string | undefined {
  if (!ref.startsWith('asset:')) return undefined;
  const wanted = assetKey(ref.slice('asset:'.length));
  if (!wanted) return undefined;
  return cache.get(wanted)?.objectUrl;
}

const ASSET_REF_RE = /asset:([^\s"',}\]]+)/g;

/** 剧本里引用了、但本地素材库里没有的素材名（去重，按出现顺序；预载完成后准确） */
export function missingLocalAssetRefs(script: string): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const m of script.matchAll(ASSET_REF_RE)) {
    const key = assetKey(m[1]);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!cache.has(key)) missing.push(m[1]);
  }
  return missing;
}

/** 剧本引用的本地素材里有没有音频/视频（导出失败时给针对性提示用） */
export function hasAudioVideoAssetRefs(script: string): boolean {
  for (const m of script.matchAll(ASSET_REF_RE)) {
    const hit = cache.get(assetKey(m[1]));
    if (hit && hit.kind !== 'image') return true;
  }
  return false;
}

// ---------- 导入 / 删除 / 改名 ----------

export async function importLocalAssetFiles(
  files: FileList | File[],
): Promise<{ added: string[]; failed: string[]; unsupported: string[] }> {
  const added: string[] = [];
  const failed: string[] = [];
  const unsupported: string[] = [];
  await initLocalAssets();
  for (const file of Array.from(files)) {
    const kind = kindFromMime(file.type);
    if (!kind) { failed.push(file.name); unsupported.push(file.name); continue; }
    const name = assetKey(file.name) || file.name;
    const record: StoredAsset = {
      key: assetKey(name),
      name,
      kind,
      mime: file.type,
      size: file.size,
      blob: file,
      addedAt: Date.now(),
    };
    try {
      await dbPut(record);
      setCacheEntry(record); // 同名覆盖：旧 objectURL 在 setCacheEntry 里 revoke
      added.push(name);
    } catch {
      // 多半是浏览器存储配额满
      failed.push(file.name);
    }
  }
  if (added.length) {
    broadcastChanged();
    notifyListeners();
  }
  return { added, failed, unsupported };
}

export async function deleteLocalAsset(name: string): Promise<void> {
  await initLocalAssets();
  const key = assetKey(name);
  await dbDelete(key);
  removeCacheEntry(key);
  broadcastChanged();
  notifyListeners();
}

export async function renameLocalAsset(
  oldName: string,
  newName: string,
): Promise<{ ok: true; name: string } | { ok: false; reason: string }> {
  await initLocalAssets();
  const oldKey = assetKey(oldName);
  const next = assetKey(newName);
  if (!next) return { ok: false, reason: '新名字不能为空' };
  if (next === oldKey) return { ok: true, name: next };
  const entry = cache.get(oldKey);
  if (!entry) return { ok: false, reason: `找不到素材「${oldName}」` };
  if (cache.has(next)) return { ok: false, reason: `已经有叫「${next}」的素材了，换个名字` };
  const record: StoredAsset = {
    key: next,
    name: next,
    kind: entry.kind,
    mime: entry.mime,
    size: entry.size,
    blob: entry.blob,
    addedAt: entry.addedAt,
  };
  await dbRename(oldKey, record);
  // objectURL 与 Blob 绑定、与名字无关：直接搬到新键下继续用，不 revoke
  cache.delete(oldKey);
  cache.set(next, { ...record, objectUrl: entry.objectUrl });
  broadcastChanged();
  notifyListeners();
  return { ok: true, name: next };
}

// ---------- 导出 ----------

/**
 * 同步版引用替换（兼容旧调用）：asset:素材名 → 内存 objectURL。
 * blob: 地址同源可读，离线导出 iframe 与导演台同源时能直接用；
 * 正式导出请用 prepareLocalAssetRefsForExport（图片走已验证的 dataURL 路径）。
 * 没导入的引用原样保留（调用方先用 missingLocalAssetRefs 拦）。
 */
export function inlineLocalAssetRefs(script: string): string {
  return script.replace(ASSET_REF_RE, (whole, name: string) => resolveLocalAssetRef(`asset:${name}`) ?? whole);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('图片素材读取失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 导出专用（只换导出副本，不动原剧本）：先确保预载完成，再把 asset: 引用换成
 * 离线导出舞台能直接读的地址——
 * - 图片：dataURL 内联（沿用旧版已验证能过上游导出预检的路径）；
 * - 音频/视频：内存 objectURL（blob:），不做 base64 内联，避免大文件爆内存。
 *   blob: 地址按源（origin）有效：导出舞台是同源 iframe、导演台页面在导出期间
 *   一直活着，所以 iframe 里能读到；导出结束前不要删除/改名正在导出的素材
 *   （删除会 revoke，改名不影响 URL）。
 * 没导入的引用原样保留，调用方先用 missingLocalAssetRefs 拦截并提示。
 */
export async function prepareLocalAssetRefsForExport(script: string): Promise<string> {
  await initLocalAssets();
  const replacements = new Map<string, string>();
  for (const m of script.matchAll(ASSET_REF_RE)) {
    const key = assetKey(m[1]);
    if (!key || replacements.has(key)) continue;
    const entry = cache.get(key);
    if (!entry) continue;
    replacements.set(key, entry.kind === 'image' ? await blobToDataUrl(entry.blob) : entry.objectUrl);
  }
  if (!replacements.size) return script;
  return script.replace(ASSET_REF_RE, (whole, name: string) => replacements.get(assetKey(name)) ?? whole);
}
