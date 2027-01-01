import { useEffect, useMemo, useRef, useState } from 'react';
import { STAGE_READY, type DirectorStageApi, type StageProgress } from '../director/stageApi';
import { studioStagePath } from '../stages/registry';
import { declaredStepDuration } from '../stages/win7/director/timing';
import { parseDirectorScript, normalizeToJsonl } from '../stages/win7/director/parser';
import AssetLibrary from '../AssetLibrary';
import { useSegments, SegmentList, LineWriter } from '../segments';
import './mobile.css';

/**
 * 手机版导演台（剪映式布局层）。
 * 只做布局与指令行编辑：舞台播放走现有 DirectorStageApi，剧本仍是 JSONL 一行一指令。
 */

interface StepLine {
  lineNo: number; // 原始行号（0 起）
  raw: string;
  op: string;
  obj: Record<string, unknown> | null;
  ms: number;
  startMs: number;
  group: string;
}

const PX_PER_SEC = 28;
const STAGE_W = 1280;
const STAGE_H = 720;
const MIN_BLOCK = 34;

function parseScript(text: string): { steps: StepLine[]; groups: { name: string; firstStep: number }[]; totalMs: number } {
  const steps: StepLine[] = [];
  const groups: { name: string; firstStep: number }[] = [];
  let group = '';
  let clock = 0;
  text.split('\n').forEach((raw, lineNo) => {
    const t = raw.trim();
    if (t.startsWith('//') || t.startsWith('#')) {
      const m = t.replace(/^\/\/\s*|^#\s*/, '').replace(/=+/g, '').trim();
      if (m) { group = m; groups.push({ name: m, firstStep: steps.length }); }
      return;
    }
    if (!t) return;
    let obj: Record<string, unknown> | null = null;
    try { obj = JSON.parse(t); } catch { /* 非法行也占一块，标红 */ }
    const ms = obj ? Math.max(0, declaredStepDuration(obj).ms || 0) : 0;
    steps.push({ lineNo, raw, op: obj ? String(obj.op ?? '?') : '⚠ 解析错误', obj, ms, startMs: clock, group });
    clock += ms;
  });
  return { steps, groups, totalMs: clock };
}

function opClass(op: string) {
  if (op === 'wait') return 'wait';
  if (op === 'type') return 'type';
  if (op.startsWith('camera.')) return 'camera';
  if (op.startsWith('cursor.') || op === 'scroll') return 'cursor';
  if (op.startsWith('audio.')) return 'audio';
  if (op === 'subtitle') return 'subtitle';
  if (op.startsWith('qq.')) return 'qq';
  if (op.startsWith('claude.')) return 'claude';
  if (op === 'os.countdown') return 'countdown';
  return 'scene';
}

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const NUM_FIELDS = ['ms', 'duration', 'cps', 'holdMs', 'seconds', 'eraseCps', 'hesitateMs', 'afterErasePauseMs', 'readMs', 'typingMs', 'fill', 'maxZoom', 'volume'];

export default function MobileDirector() {
  const seg = useSegments();
  const script = seg.active.script;
  const setScript = seg.updateActiveScript;
  const [selected, setSelected] = useState(-1);
  const [tab, setTab] = useState<'shots' | 'steps' | 'subtitle' | 'audio' | 'assets' | 'export'>('steps');
  const [progress, setProgress] = useState<StageProgress | null>(null);
  const [resolution, setResolution] = useState('1080p');
  const [notice, setNotice] = useState('');
  const [writerOpen, setWriterOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [jump, setJump] = useState<{ line: number; nonce: number } | null>(null);
  const draftCheck = useMemo(() => parseDirectorScript(draft), [draft]);
  useEffect(() => { if (writerOpen) localStorage.setItem(`lucid-draft-${seg.active.id}`, draft); }, [draft, writerOpen, seg.active.id]);
  useEffect(() => { setSelected(-1); }, [seg.active.id]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const apiRef = useRef<DirectorStageApi | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageScale, setStageScale] = useState(0.3);

  const { steps, groups, totalMs } = useMemo(() => parseScript(script), [script]);
  const prefixMs = useMemo(() => parseScript(seg.prefixScript).totalMs, [seg.prefixScript]);
  const prefixLines = seg.prefixScript ? seg.prefixScript.split('\n').length : 0;
  const combinedScript = seg.prefixScript ? `${seg.prefixScript}\n${script}` : script;
  const playing = progress?.status === 'playing';
  const elapsed = progress?.elapsedMs ?? 0;

  useEffect(() => {
    const ready = (e: MessageEvent) => {
      if (e.origin === location.origin && e.source === frameRef.current?.contentWindow && e.data === STAGE_READY) {
        const api = frameRef.current?.contentWindow?.__SIM_DIRECTOR__;
        if (api) { apiRef.current = api; api.subscribe(setProgress); }
      }
    };
    window.addEventListener('message', ready);
    return () => window.removeEventListener('message', ready);
  }, []);

  // 舞台固定 1280x720 电脑分辨率，等比缩放适配预览区（letterbox，不按手机宽度重排）
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (w > 0) setStageScale(w / STAGE_W);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 播放时时间线自动滚动，播放头保持中间
  useEffect(() => {
    const el = trackRef.current;
    if (!el || !playing) return;
    el.scrollLeft = (elapsed / 1000) * PX_PER_SEC;
  }, [elapsed, playing]);

  const play = async () => {
    const api = apiRef.current;
    if (!api) { setNotice('舞台还没加载好，稍等'); return; }
    if (playing) { api.pause(); return; }
    if (progress?.status === 'paused') { api.resume(); return; }
    if (!script.trim()) { setNotice('先点「写剧本」给这一段粘贴剧本'); return; }
    setNotice('');
    const r = await api.run(combinedScript, { startMs: prefixMs });
    if (r.status === 'failed') setNotice(`第 ${r.line} 行出错：${r.message}`);
  };

  const stop = () => { apiRef.current?.stop(); setProgress(null); };

  const importFile = async (f: File) => {
    const text = await f.text();
    const normalized = normalizeToJsonl(text);
    setScript(normalized ?? text);
    setSelected(-1);
    setNotice(`已导入到「${seg.active.name}」`);
  };

  const applyDraft = async (andPlay: boolean) => {
    const t = draft.trim();
    if (!t) { setNotice('先粘贴或写剧本'); return; }
    const r = parseDirectorScript(draft);
    if (r.errors.length) { setNotice(`还有 ${r.errors.length} 处错误，先改红字`); return; }
    const text = normalizeToJsonl(draft) ?? draft.replace(/\r\n/g, '\n');
    setDraft(text);
    setScript(text); setSelected(-1); setWriterOpen(false);
    setNotice(`已载入 ${r.steps.length} 条指令到「${seg.active.name}」`);
    if (andPlay) {
      const api = apiRef.current;
      if (!api) { setNotice('舞台还没加载好，稍等再点播放'); return; }
      const res = await api.run(seg.prefixScript ? `${seg.prefixScript}\n${text}` : text, { startMs: prefixMs });
      if (res.status === 'failed') setNotice(`第 ${res.line} 行出错：${res.message}`);
    }
  };

  const exportJsonl = () => {
    const blob = new Blob([seg.wholeScript], { type: 'text/plain;charset=utf-8' });
    setNotice(`已导出整集（${seg.segments.length} 段拼接${seg.disconnectedCount ? `，${seg.disconnectedCount} 段已断开` : ''}）`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '剧本.jsonl';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const updateField = (step: StepLine, field: string, value: number) => {
    if (!step.obj || Number.isNaN(value)) return;
    const lines = script.split('\n');
    lines[step.lineNo] = JSON.stringify({ ...step.obj, [field]: value });
    setScript(lines.join('\n'));
  };

  // 点指令块：倍速预跑到这块前面，舞台瞬间显示那一刻的状态，停在这里待播
  const seekStep = async (i: number, andPlay = false) => {
    setSelected(i);
    const step = steps[i];
    const api = apiRef.current;
    if (!step || !api || !script.trim()) return;
    if (playing) api.stop();
    setNotice('');
    const r = await api.run(combinedScript, { startMs: prefixMs + step.startMs, startPaused: !andPlay });
    if (r.status === 'failed') setNotice(`第 ${r.line} 行出错：${r.message}`);
  };

  const jumpToStep = (i: number) => {
    const el = trackRef.current;
    if (el && steps[i]) el.scrollLeft = (steps[i].startMs / 1000) * PX_PER_SEC;
    void seekStep(i);
  };

  const sel = selected >= 0 ? steps[selected] : undefined;
  const selFields = sel?.obj ? NUM_FIELDS.filter(f => typeof sel.obj![f] === 'number' || (sel.op === 'wait' && f === 'ms') || ((sel.op === 'type' || sel.op === 'claude.user' || sel.op === 'claude.reply') && f === 'cps')) : [];

  return (
    <div className="md-root">
      <header className="md-top">
        <button className="md-icon" onClick={stop} aria-label="停止">✕</button>
        <button className="md-write" onClick={() => { setDraft(localStorage.getItem(`lucid-draft-${seg.active.id}`) ?? script); setWriterOpen(true); }}>写剧本</button>
        <button className="md-chip" onClick={() => fileRef.current?.click()}>导入</button>
        <input ref={fileRef} type="file" accept=".jsonl,.json,.txt" hidden
          onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
        <span className="md-spacer" />
        <select className="md-chip" value={resolution} onChange={e => setResolution(e.target.value)} aria-label="分辨率">
          <option>720p</option><option>1080p</option><option>1440p</option>
        </select>
        <button className="md-export" onClick={() => setTab('export')}>导出</button>
      </header>

      <section className="md-stage">
        <div className="md-stage-frame" ref={stageBoxRef} style={{ height: STAGE_H * stageScale }}>
          <iframe ref={frameRef} src={studioStagePath('preview', 'win7')} title="舞台预览" allow="autoplay"
            width={STAGE_W} height={STAGE_H}
            style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${stageScale})`, transformOrigin: 'top left' }} />
        </div>
      </section>

      <div className="md-transport">
        <span className="md-time">{fmt(elapsed)} / {fmt(totalMs)}</span>
        <button className="md-play" onClick={() => void play()} aria-label={playing ? '暂停' : '播放'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <span className="md-time md-time-r">{seg.active.name} · {steps.length} 条</span>
      </div>
      {notice && <div className="md-notice" role="status">{notice}</div>}

      <section className="md-timeline" ref={trackRef}>
        <div className="md-playhead" />
        <div className="md-track" style={{ width: Math.max(320, (totalMs / 1000) * PX_PER_SEC + 80) }}>
          {steps.length === 0 && <div className="md-empty">点上方「写剧本」粘贴剧本，这里一行一条指令排成时间线</div>}
          {steps.map((s, i) => (
            <button key={s.lineNo} className={`md-block md-${opClass(s.op)}${i === selected ? ' sel' : ''}${progress && progress.line === s.lineNo + 1 + prefixLines ? ' now' : ''}`}
              style={{ left: (s.startMs / 1000) * PX_PER_SEC + 40, width: Math.max(MIN_BLOCK, (s.ms / 1000) * PX_PER_SEC - 3) }}
              onClick={() => void seekStep(i)} title={`${s.op} ${(s.ms / 1000).toFixed(1)}s · 点击定位到此处`}>
              <span>{s.op}</span>
              {s.ms > 0 && <small>{(s.ms / 1000).toFixed(1)}s</small>}
            </button>
          ))}
        </div>
      </section>

      <section className="md-panel">
        {tab === 'shots' && (
          <div className="md-list">
            <SegmentList api={seg} />
            <p className="md-dim">本段分镜（点定位）：</p>
            {groups.length === 0 && <p className="md-dim">剧本里用 // ===== 1-01 标题 ===== 注释划分分镜</p>}
            {groups.map((g, i) => (
              <button key={i} className="md-row" onClick={() => jumpToStep(g.firstStep)}>{g.name}</button>
            ))}
          </div>
        )}
        {tab === 'steps' && (
          sel ? (
            <div className="md-params">
              <div className="md-params-head">
                <strong>{sel.op}</strong>
                <span>第 {sel.lineNo + 1} 行{sel.group ? ` · ${sel.group}` : ''}</span>
              </div>
              {selFields.length === 0 && <p className="md-dim">这条指令没有可调数字，文本类参数在电脑版改</p>}
              {selFields.map(f => (
                <label key={f} className="md-field">
                  <span>{f}</span>
                  <input type="number" inputMode="decimal" defaultValue={Number(sel.obj![f] ?? (f === 'cps' ? 5.8 : 0))}
                    key={`${sel.lineNo}-${f}-${String(sel.obj![f])}`}
                    onBlur={e => updateField(sel, f, Number(e.target.value))}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                </label>
              ))}
              {typeof sel.obj?.text === 'string' && <p className="md-text">{String(sel.obj.text)}</p>}
              <button className="md-chip" onClick={() => void seekStep(selected, true)}>从此处播放</button>
            </div>
          ) : <p className="md-dim md-pad">点时间线上的指令块，在这里改停顿、打字速度等数字</p>
        )}
        {tab === 'subtitle' && <p className="md-dim md-pad">字幕指令（subtitle）在时间线里是紫色块，点它改 duration。批量字幕编辑后加。</p>}
        {tab === 'audio' && <p className="md-dim md-pad">音效指令（audio.*）在时间线里是绿色块。音效库后加。</p>}
        {tab === 'assets' && <AssetLibrary onNotice={setNotice} />}
        {tab === 'export' && (
          <div className="md-list">
            <button className="md-row" onClick={exportJsonl}>导出整集 JSONL（{seg.segments.length} 段拼接）</button>
            <p className="md-dim">导出 MP4（{resolution} 逐帧渲染）在电脑版导演台做，手机算力不够。手机改完剧本导出 JSONL，电脑导入接着排。</p>
          </div>
        )}
      </section>

      <nav className="md-tabs">
        {([['shots', '段落'], ['steps', '指令'], ['subtitle', '字幕'], ['audio', '音效'], ['assets', '素材'], ['export', '导出']] as const).map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>

      {writerOpen && (
        <div className="md-writer" role="dialog" aria-label="写剧本">
          <header className="md-writer-top">
            <button className="md-icon" onClick={() => setWriterOpen(false)} aria-label="关闭">✕</button>
            <strong>写剧本 · {seg.active.name}</strong>
            <span className={draftCheck.errors.length ? 'md-bad' : 'md-good'}>
              {draft.trim() ? (draftCheck.errors.length ? `${draftCheck.errors.length} 处错误` : `校验通过 · ${draftCheck.steps.length} 条`) : '粘贴 JSONL，一行一条'}
            </span>
          </header>
          <div className="md-writer-area-wrap">
            <LineWriter value={draft} onChange={setDraft} autoFocus jump={jump}
              errorLines={new Set(draftCheck.errors.map(e => e.line))}
              placeholder={'这一段的剧本粘贴到这里，一行一条指令\n// 注释行可以保留\n{"op":"wait","ms":1000}'} />
          </div>
          {draftCheck.errors.length > 0 && (
            <div className="md-writer-errors">
              {draftCheck.errors.slice(0, 20).map((e, i) => (
                <button key={i} className="md-err-row" onClick={() => setJump({ line: e.line, nonce: Date.now() })}>
                  <code>第{e.line}行</code>{e.message}
                </button>
              ))}
              {draftCheck.errors.length > 20 && <div>…还有 {draftCheck.errors.length - 20} 处</div>}
            </div>
          )}
          <footer className="md-writer-foot">
            <button className="md-chip" onClick={() => setDraft('')}>清空</button>
            <button className="md-chip" onClick={() => void applyDraft(false)}>载入本段</button>
            <button className="md-export" onClick={() => void applyDraft(true)}>载入并播放本段</button>
          </footer>
        </div>
      )}
    </div>
  );
}
