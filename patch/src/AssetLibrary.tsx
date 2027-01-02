import { useEffect, useRef, useState } from 'react';
import {
  loadLocalAssets, importLocalAssetFiles, deleteLocalAsset, renameLocalAsset,
  initLocalAssets, onLocalAssetsChanged,
  assetKey, type LocalAsset, type LocalAssetKind,
} from './localAssets';

/**
 * 本地素材库面板（电脑版/手机版共用）。
 * 图片/音频/视频只存本机浏览器 IndexedDB，不上传；剧本里用 asset:素材名 引用。
 * 不设容量上限，只显示占用（用户拍板）；视频规格 1280×720 只是提示文案。
 */

const KIND_LABEL: Record<LocalAssetKind, string> = { image: '图片', audio: '音频', video: '视频' };
const KIND_ICON: Record<LocalAssetKind, string> = { image: '🖼', audio: '🎵', video: '🎬' };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export default function AssetLibrary({ onNotice, missing = [] }: { onNotice?: (msg: string) => void; missing?: string[] }) {
  const [assets, setAssets] = useState<LocalAsset[]>(() => loadLocalAssets());
  const [renaming, setRenaming] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<{ usage?: number; quota?: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    setAssets(loadLocalAssets());
    if (navigator.storage?.estimate) {
      void navigator.storage.estimate()
        .then(est => setQuota({ usage: est.usage, quota: est.quota }))
        .catch(() => setQuota(null));
    }
  };

  // 挂载时确保 IndexedDB 预载完成（旧 localStorage 图片也会在这一步迁移）
  useEffect(() => {
    let alive = true;
    initLocalAssets()
      .then(() => { if (alive) { refresh(); setLoading(false); } })
      .catch(err => {
        if (!alive) return;
        setLoading(false);
        onNotice?.(`素材库打开失败：${err instanceof Error ? err.message : String(err)}`);
      });
    const off = onLocalAssetsChanged(refresh);
    return () => { alive = false; off(); };
    // onNotice 只在挂载失败时用一次，不随父组件重渲染重复预载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const { added, failed, unsupported } = await importLocalAssetFiles(files);
      refresh();
      if (added.length) onNotice?.(`已导入素材：${added.join('、')}。剧本里写 asset:${added[0]} 引用，名字对不上就在下面改名`);
      if (unsupported.length) onNotice?.(`不支持的类型，没导入：${unsupported.join('、')}（只收图片、音频、视频）`);
      const otherFailed = failed.filter(name => !unsupported.includes(name));
      if (otherFailed.length) onNotice?.(`没导入成功：${otherFailed.join('、')}（浏览器本地空间可能满了，删点不用的素材再试）`);
    } catch (err) {
      onNotice?.(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const rename = async (oldName: string) => {
    const next = assetKey(renaming[oldName] ?? '');
    if (!next || next === oldName) return;
    try {
      const r = await renameLocalAsset(oldName, next);
      if (!r.ok) { onNotice?.(r.reason); return; }
      setRenaming(prev => ({ ...prev, [oldName]: '' }));
      refresh();
      onNotice?.(`已改名，剧本里引用 asset:${r.name}`);
    } catch (err) {
      onNotice?.(`改名失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const remove = async (name: string) => {
    try {
      await deleteLocalAsset(name);
      refresh();
      onNotice?.(`已删除素材「${name}」`);
    } catch (err) {
      onNotice?.(`删除失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const copyRef = async (name: string) => {
    try {
      await navigator.clipboard.writeText(`asset:${name}`);
      onNotice?.(`已复制 asset:${name}`);
    } catch {
      onNotice?.(`剧本里写 asset:${name}`);
    }
  };

  const stillMissing = missing.filter(name => !assets.some(a => assetKey(a.name) === assetKey(name)));
  const totalSize = assets.reduce((sum, a) => sum + a.size, 0);

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
      {stillMissing.length > 0 && (
        <p style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'rgba(232,112,58,.16)', border: '1px solid #e8703a', fontSize: 13, lineHeight: 1.6 }}>
          剧本还缺素材：<strong>{stillMissing.join('、')}</strong>。点下面「导入素材」选图片/音频/视频，导入后把名字改成
          {stillMissing.map(name => `「${name}」`).join('、')}，再回去导出。
        </p>
      )}
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, opacity: 0.85 }}>
        导入的图片、音频、视频只存这台设备的浏览器里，不上传。剧本里用 <code>asset:素材名</code> 引用，
        比如美图秀秀打开检修单：<code>{'{"op":"os.open","appId":"meitu-xiuxiu","payload":{"photoUrl":"asset:检修单"}}'}</code>；
        音频用 <code>audio.play</code>、视频用 <code>video.play</code> 或 QQ 影音，src 同样写 <code>asset:素材名</code>。
        视频建议 1280×720、H.264/AAC 的 mp4，文件别太大，导出更稳。
      </p>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        style={{ padding: '10px 14px', borderRadius: 8, border: 'none', background: '#e8703a', color: '#fff', fontSize: 14, cursor: 'pointer' }}
      >
        导入素材（图片/音频/视频）
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*,audio/*,video/*"
        multiple
        hidden
        onChange={e => { void onFiles(e.target.files); e.target.value = ''; }}
      />
      <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
        {loading ? '正在读取本地素材…' : `共 ${assets.length} 个素材，占用 ${formatSize(totalSize)}`}
        {!loading && quota?.quota ? ` · 浏览器可用空间约 ${formatSize(quota.quota)}${quota.usage !== undefined ? `，本站已用 ${formatSize(quota.usage)}` : ''}` : ''}
      </p>
      {!loading && assets.length === 0 && <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>还没有素材。导入后把名字改成剧本里引用的名字（如「检修单」）。</p>}
      {assets.map(a => (
        <div key={a.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', border: '1px solid rgba(128,128,128,.35)', borderRadius: 10, padding: 8 }}>
          {a.kind === 'image' && (
            <img src={a.objectUrl} alt={a.name} style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 6, flex: 'none' }} />
          )}
          {a.kind === 'video' && (
            <video src={a.objectUrl} controls preload="metadata" style={{ width: 128, height: 72, objectFit: 'contain', borderRadius: 6, flex: 'none', background: '#000' }} />
          )}
          {a.kind === 'audio' && (
            <span aria-hidden style={{ width: 64, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, borderRadius: 6, flex: 'none', background: 'rgba(128,128,128,.15)' }}>{KIND_ICON.audio}</span>
          )}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {KIND_ICON[a.kind]} {a.name}
            </strong>
            <span style={{ fontSize: 12, opacity: 0.7 }}>
              {KIND_LABEL[a.kind]} · asset:{a.name} · {formatSize(a.size)}{a.mime ? ` · ${a.mime}` : ''}
            </span>
            {a.kind === 'audio' && (
              <audio src={a.objectUrl} controls preload="metadata" style={{ width: '100%', height: 32 }} />
            )}
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                value={renaming[a.name] ?? ''}
                placeholder="改成剧本里的名字"
                onChange={e => setRenaming(r => ({ ...r, [a.name]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') void rename(a.name); }}
                style={{ flex: 1, minWidth: 110, padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,.5)', background: 'transparent', color: 'inherit', fontSize: 13 }}
              />
              <button type="button" onClick={() => void rename(a.name)} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}>改名</button>
              <button type="button" onClick={() => void copyRef(a.name)} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}>复制引用</button>
              <button
                type="button"
                onClick={() => void remove(a.name)}
                style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}
              >
                删除
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
