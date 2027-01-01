import { useRef, useState } from 'react';
import {
  loadLocalAssets, importLocalAssetFiles, deleteLocalAsset, assetKey, type LocalAsset,
} from './localAssets';

/**
 * 本地素材库面板（电脑版/手机版共用）。
 * 图片只存本机浏览器，不上传；剧本里用 asset:素材名 引用。
 */
export default function AssetLibrary({ onNotice, missing = [] }: { onNotice?: (msg: string) => void; missing?: string[] }) {
  const [assets, setAssets] = useState<LocalAsset[]>(() => loadLocalAssets());
  const [renaming, setRenaming] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => setAssets(loadLocalAssets());

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const { added, failed } = await importLocalAssetFiles(files);
    refresh();
    if (added.length) onNotice?.(`已导入素材：${added.join('、')}。剧本里写 asset:${added[0]} 引用，名字对不上就在下面改名`);
    if (failed.length) onNotice?.(`没导入成功：${failed.join('、')}（不是图片，或浏览器本地空间满了）`);
  };

  const rename = (oldName: string) => {
    const next = assetKey(renaming[oldName] ?? '');
    if (!next || next === oldName) return;
    const list = loadLocalAssets();
    if (list.some(a => a.name !== oldName && assetKey(a.name) === next)) {
      onNotice?.(`已经有叫「${next}」的素材了，换个名字`);
      return;
    }
    const hit = list.find(a => a.name === oldName);
    if (!hit) return;
    hit.name = next;
    try {
      localStorage.setItem('lucid-local-assets-v1', JSON.stringify(list));
    } catch { /* 改名不增加体积，基本不会失败 */ }
    setRenaming(r => ({ ...r, [oldName]: '' }));
    refresh();
    onNotice?.(`已改名，剧本里引用 asset:${next}`);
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

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
      {stillMissing.length > 0 && (
        <p style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'rgba(232,112,58,.16)', border: '1px solid #e8703a', fontSize: 13, lineHeight: 1.6 }}>
          剧本还缺素材：<strong>{stillMissing.join('、')}</strong>。点下面「导入图片素材」选图，导入后把名字改成
          {stillMissing.map(name => `「${name}」`).join('、')}，再回去导出。
        </p>
      )}
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, opacity: 0.85 }}>
        导入的图片只存这台设备的浏览器里，不上传。剧本里用 <code>asset:素材名</code> 引用，
        比如美图秀秀打开检修单：<code>{'{"op":"os.open","appId":"meitu-xiuxiu","payload":{"photoUrl":"asset:检修单"}}'}</code>
      </p>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        style={{ padding: '10px 14px', borderRadius: 8, border: 'none', background: '#e8703a', color: '#fff', fontSize: 14, cursor: 'pointer' }}
      >
        导入图片素材
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={e => { void onFiles(e.target.files); e.target.value = ''; }}
      />
      {assets.length === 0 && <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>还没有素材。导入后把名字改成剧本里引用的名字（如「检修单」）。</p>}
      {assets.map(a => (
        <div key={a.name} style={{ display: 'flex', gap: 10, alignItems: 'center', border: '1px solid rgba(128,128,128,.35)', borderRadius: 10, padding: 8 }}>
          <img src={a.dataUrl} alt={a.name} style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 6, flex: 'none' }} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</strong>
            <span style={{ fontSize: 12, opacity: 0.7 }}>asset:{a.name} · {Math.max(1, Math.round(a.size / 1024))} KB</span>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                value={renaming[a.name] ?? ''}
                placeholder="改成剧本里的名字"
                onChange={e => setRenaming(r => ({ ...r, [a.name]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') rename(a.name); }}
                style={{ flex: 1, minWidth: 110, padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,.5)', background: 'transparent', color: 'inherit', fontSize: 13 }}
              />
              <button type="button" onClick={() => rename(a.name)} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}>改名</button>
              <button type="button" onClick={() => void copyRef(a.name)} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer' }}>复制引用</button>
              <button
                type="button"
                onClick={() => { deleteLocalAsset(a.name); refresh(); onNotice?.(`已删除素材「${a.name}」`); }}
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
