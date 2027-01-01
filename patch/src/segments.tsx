import { useEffect, useMemo, useRef, useState } from 'react';
import { declaredStepDuration } from './stages/win7/director/timing';

/**
 * 段落管理（桌面/手机共用）。
 * 剧集拆成段落，一段含几个分镜、单独写 JSON；导演台一次只打开一段改。
 * 段落开头状态由上一段结尾提供（播放时倍速预跑前面段落，只读不能改）；
 * 中间段改了，后面段落直接断开、开头状态冻结（存下断开时的前面剧本），
 * 手动「重新衔接」才更新。数据存 localStorage，导出整集按段落顺序拼接。
 */

export interface Segment {
  id: string;
  name: string;
  script: string;
  /** 开头是否承接上一段结尾；false = 已断开，开头冻结在 frozenPrefix */
  linked: boolean;
  frozenPrefix: string | null;
}

const SEGMENTS_KEY = 'lucid-segments-v1';
const LEGACY_SCRIPT_KEY = 'lucid-mobile-script';

let seq = 0;
const newId = () => `seg-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function concatScripts(scripts: string[]): string {
  return scripts.map(s => s.replace(/\s+$/, '')).filter(s => s.trim()).join('\n');
}

function loadSegments(): { segments: Segment[]; activeId: string } {
  try {
    const raw = localStorage.getItem(SEGMENTS_KEY);
    if (raw) {
      const data = JSON.parse(raw) as { segments: Segment[]; activeId: string };
      if (Array.isArray(data.segments) && data.segments.length) {
        const segments = data.segments.map(s => ({
          id: String(s.id || newId()),
          name: String(s.name || '段落'),
          script: String(s.script ?? ''),
          linked: s.linked !== false,
          frozenPrefix: typeof s.frozenPrefix === 'string' ? s.frozenPrefix : null,
        }));
        const activeId = segments.some(s => s.id === data.activeId) ? data.activeId : segments[0].id;
        return { segments, activeId };
      }
    }
  } catch { /* 坏数据走迁移 */ }
  // 旧版整集草稿迁移成第一段，不丢剧本
  const legacy = localStorage.getItem(LEGACY_SCRIPT_KEY) ?? '';
  const first: Segment = { id: newId(), name: '段落 1', script: legacy, linked: true, frozenPrefix: null };
  return { segments: [first], activeId: first.id };
}

/** 改动第 i 段后，后面还衔接着的段落全部断开，开头冻结在改动前的前面剧本 */
function disconnectAfter(segments: Segment[], i: number): Segment[] {
  return segments.map((s, j) => {
    if (j <= i || !s.linked) return s;
    return { ...s, linked: false, frozenPrefix: concatScripts(segments.slice(0, j).map(x => x.script)) };
  });
}

export function useSegments() {
  const [state, setState] = useState(loadSegments);
  const { segments, activeId } = state;
  const activeIndex = Math.max(0, segments.findIndex(s => s.id === activeId));
  const active = segments[activeIndex];

  useEffect(() => {
    localStorage.setItem(SEGMENTS_KEY, JSON.stringify(state));
    // 兼容旧键：整集拼接同步过去
    localStorage.setItem(LEGACY_SCRIPT_KEY, concatScripts(state.segments.map(s => s.script)));
  }, [state]);

  const wholeScript = useMemo(() => concatScripts(segments.map(s => s.script)), [segments]);
  // 当前段的开头状态来源：衔接时是前面段落现状，断开时是冻结的那份
  const prefixScript = activeIndex === 0
    ? ''
    : active.linked
      ? concatScripts(segments.slice(0, activeIndex).map(s => s.script))
      : (active.frozenPrefix ?? concatScripts(segments.slice(0, activeIndex).map(s => s.script)));
  const disconnectedCount = segments.filter((s, i) => i > 0 && !s.linked).length;

  const setActiveId = (id: string) => setState(st => ({ ...st, activeId: id }));

  const updateActiveScript = (text: string) => {
    setState(st => {
      const i = st.segments.findIndex(s => s.id === st.activeId);
      if (i < 0 || st.segments[i].script === text) return st;
      const disconnected = disconnectAfter(st.segments, i);
      const next = disconnected.map((s, j) => (j === i ? { ...s, script: text } : s));
      return { ...st, segments: next };
    });
  };

  const addSegment = () => {
    setState(st => {
      const i = st.segments.findIndex(s => s.id === st.activeId);
      const seg: Segment = {
        id: newId(), name: `段落 ${st.segments.length + 1}`, script: '', linked: true, frozenPrefix: null,
      };
      const next = [...st.segments];
      next.splice(i + 1, 0, seg);
      // 新段插进来，后面段落的开头来源变了，断开待手动衔接
      return { segments: disconnectAfter(next, i + 1), activeId: seg.id };
    });
  };

  const deleteSegment = (id: string) => {
    setState(st => {
      if (st.segments.length <= 1) return st;
      const i = st.segments.findIndex(s => s.id === id);
      if (i < 0) return st;
      const disconnected = disconnectAfter(st.segments, i);
      const next = disconnected.filter(s => s.id !== id);
      const activeId2 = st.activeId === id ? next[Math.min(i, next.length - 1)].id : st.activeId;
      return { segments: next, activeId: activeId2 };
    });
  };

  const renameSegment = (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState(st => ({ ...st, segments: st.segments.map(s => (s.id === id ? { ...s, name: trimmed } : s)) }));
  };

  const moveSegment = (id: string, dir: -1 | 1) => {
    setState(st => {
      const i = st.segments.findIndex(s => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= st.segments.length) return st;
      const disconnected = disconnectAfter(st.segments, Math.min(i, j) - 1 < 0 ? -1 : Math.min(i, j) - 1);
      const next = [...disconnected];
      [next[i], next[j]] = [next[j], next[i]];
      // 顺序变了，涉及位置之后的段落开头都不可信，断开
      return { ...st, segments: disconnectAfter(next, Math.min(i, j) - 1) };
    });
  };

  const reconnectSegment = (id: string) => {
    setState(st => ({
      ...st,
      segments: st.segments.map(s => (s.id === id ? { ...s, linked: true, frozenPrefix: null } : s)),
    }));
  };

  return {
    segments, active, activeIndex, wholeScript, prefixScript, disconnectedCount,
    setActiveId, updateActiveScript, addSegment, deleteSegment, renameSegment, moveSegment, reconnectSegment,
  };
}

export type SegmentsApi = ReturnType<typeof useSegments>;

function segmentStats(script: string) {
  let steps = 0;
  let shots = 0;
  let ms = 0;
  for (const raw of script.split('\n')) {
    const t = raw.trim();
    if (t.startsWith('//') || t.startsWith('#')) { if (t.replace(/^\/\/\s*|^#\s*/, '').replace(/=+/g, '').trim()) shots++; continue; }
    if (!t) continue;
    steps++;
    try { ms += Math.max(0, declaredStepDuration(JSON.parse(t)).ms || 0); } catch { /* 坏行不计时 */ }
  }
  return { steps, shots, ms };
}

const fmtMs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** 段落列表：桌面放左侧栏，手机放「段落」页。点段落打开它单独编辑。 */
export function SegmentList({ api, onSelect }: { api: SegmentsApi; onSelect?: () => void }) {
  const [renaming, setRenaming] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const { segments, active } = api;
  return (
    <div className="seg-list">
      <style>{SEG_CSS}</style>
      {segments.map((s, i) => {
        const st = segmentStats(s.script);
        const isActive = s.id === active.id;
        const disconnected = i > 0 && !s.linked;
        return (
          <div key={s.id} className={`seg-card${isActive ? ' on' : ''}${disconnected ? ' cut' : ''}`}>
            <button className="seg-main" onClick={() => { api.setActiveId(s.id); onSelect?.(); }}
              title="打开这一段单独编辑">
              <span className="seg-name">{i + 1}. {s.name}</span>
              <small>{st.shots} 分镜 · {st.steps} 条 · {fmtMs(st.ms)}</small>
            </button>
            <div className="seg-status">
              {i === 0
                ? <span>开头：桌面初始状态</span>
                : disconnected
                  ? <span className="seg-cut-text">已断开 · 开头冻结</span>
                  : <span>开头承接上一段 · 只读</span>}
              {disconnected && (
                <button className="seg-relink" onClick={() => api.reconnectSegment(s.id)}
                  title="开头状态更新为上一段现在的结尾">重新衔接</button>
              )}
            </div>
            {renaming === s.id ? (
              <div className="seg-rename">
                <input autoFocus value={nameDraft} onChange={e => setNameDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { api.renameSegment(s.id, nameDraft); setRenaming(''); }
                    if (e.key === 'Escape') setRenaming('');
                  }} />
                <button onClick={() => { api.renameSegment(s.id, nameDraft); setRenaming(''); }}>定</button>
              </div>
            ) : (
              <div className="seg-ops">
                <button title="改名" onClick={() => { setRenaming(s.id); setNameDraft(s.name); }}>改名</button>
                <button title="上移" disabled={i === 0} onClick={() => api.moveSegment(s.id, -1)}>↑</button>
                <button title="下移" disabled={i === segments.length - 1} onClick={() => api.moveSegment(s.id, 1)}>↓</button>
                <button title="删除这一段" disabled={segments.length <= 1} onClick={() => api.deleteSegment(s.id)}>删</button>
              </div>
            )}
          </div>
        );
      })}
      <button className="seg-add" onClick={api.addSegment}>＋ 新段落（插在当前段后面）</button>
      <p className="seg-hint">一次只改一段。改了中间段，后面自动断开、开头冻结，点「重新衔接」才更新。导出整集按段落顺序拼接。</p>
    </div>
  );
}

const SEG_CSS = `
.seg-list{display:flex;flex-direction:column;gap:6px}
.seg-card{background:#22252b;border:1px solid #31353f;border-radius:8px;padding:8px 10px}
.seg-card.on{border-color:#d97757;box-shadow:inset 0 0 0 1px #d97757}
.seg-card.cut{border-style:dashed;border-color:#8a6d1d}
.seg-main{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:left;background:none;border:0;color:#e8e9eb;cursor:pointer;padding:0;font-size:13px}
.seg-main small{color:#9aa0ab;flex:none}
.seg-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.seg-status{display:flex;align-items:center;gap:8px;margin-top:5px;font-size:11px;color:#9aa0ab}
.seg-cut-text{color:#ffb224}
.seg-relink{background:#3a2f14;border:1px solid #8a6d1d;color:#ffd9a8;border-radius:5px;padding:2px 8px;cursor:pointer;font-size:11px}
.seg-ops{display:flex;gap:4px;margin-top:6px}
.seg-ops button{background:#26292f;border:1px solid #3a3e47;color:#c9cdd4;border-radius:5px;padding:2px 8px;cursor:pointer;font-size:11px}
.seg-ops button:disabled{opacity:.35;cursor:default}
.seg-rename{display:flex;gap:4px;margin-top:6px}
.seg-rename input{flex:1;min-width:0;background:#101114;border:1px solid #3a3e47;color:#e8e9eb;border-radius:5px;padding:4px 7px;font-size:13px}
.seg-rename button{background:#d97757;border:0;color:#fff;border-radius:5px;padding:4px 10px;cursor:pointer}
.seg-add{background:#26292f;border:1px dashed #3a3e47;color:#e8e9eb;border-radius:8px;padding:9px;cursor:pointer;font-size:13px}
.seg-add:hover{background:#30343d}
.seg-hint{color:#9aa0ab;font-size:11px;line-height:1.6;margin:2px 0 0}
`;

/**
 * 带行号的 JSON 编辑区：行号与文本同步滚动，报错行行号标红，
 * 点报错列表时通过 jump 跳到对应行并选中。
 */
export function LineWriter({ value, onChange, errorLines, jump, placeholder, autoFocus }: {
  value: string;
  onChange: (v: string) => void;
  errorLines: Set<number>;
  jump: { line: number; nonce: number } | null;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lineCount = value.split('\n').length;

  useEffect(() => {
    if (!jump) return;
    const area = areaRef.current;
    if (!area) return;
    const lines = value.split('\n');
    const line = Math.min(Math.max(1, jump.line), lines.length);
    const start = lines.slice(0, line - 1).reduce((a, l) => a + l.length + 1, 0);
    area.focus();
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    const lineHeight = 20.8; // 13px * 1.6
    area.scrollTop = Math.max(0, (line - 4) * lineHeight);
    if (gutterRef.current) gutterRef.current.scrollTop = area.scrollTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  return (
    <div className="lw-wrap">
      <style>{LW_CSS}</style>
      <div className="lw-gutter" ref={gutterRef} aria-hidden>
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i} className={errorLines.has(i + 1) ? 'lw-num lw-err' : 'lw-num'}>{i + 1}</div>
        ))}
      </div>
      <textarea ref={areaRef} className="lw-area" value={value} autoFocus={autoFocus} spellCheck={false}
        autoCapitalize="off" autoComplete="off" autoCorrect="off" wrap="off" placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        onScroll={e => { if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop; }} />
    </div>
  );
}

const LW_CSS = `
.lw-wrap{flex:1;display:flex;min-height:0;background:#101114;border:1px solid #2c2c36;border-radius:10px;overflow:hidden}
.lw-gutter{flex:none;overflow:hidden;padding:12px 0;background:#17191d;border-right:1px solid #2c2c36;text-align:right}
.lw-num{font-family:ui-monospace,Consolas,monospace;font-size:13px;line-height:1.6;padding:0 8px 0 10px;color:#6b7280;font-variant-numeric:tabular-nums}
.lw-err{color:#fff;background:#b3261e;font-weight:700}
.lw-area{flex:1;min-width:0;background:transparent;border:0;outline:none;color:#e8e9eb;padding:12px;
  font-family:ui-monospace,Consolas,monospace;font-size:13px;line-height:1.6;resize:none;white-space:pre;overflow:auto}
`;
