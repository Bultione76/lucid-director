import { useEffect, useMemo, useRef, useState } from 'react';
import { STAGE_READY, type DirectorStageApi, type StageProgress } from '../director/stageApi';
import { stageBinding, studioStagePath } from '../stages/registry';
import { declaredStepDuration } from '../stages/win7/director/timing';
import { parseDirectorScript, normalizeToJsonl } from '../stages/win7/director/parser';
import { SOUND_URLS } from '../stages/win7/director/soundCatalog';
import AssetLibrary from '../AssetLibrary';
import { useSegments, SegmentList, LineWriter } from '../segments';
import {
  missingLocalAssetRefs, prepareLocalAssetRefsForExport, ensureLocalAssets, hasAudioVideoAssetRefs,
} from '../localAssets';
import './desktop.css';

/**
 * 电脑版导演台（剪映式布局，跳过入戏 AI 对话层）。
 * 左分镜 / 中舞台+时间线 / 右参数与音效库；舞台播放走 DirectorStageApi，
 * 剧本仍是 JSONL 一行一指令，与手机版共用同一份 localStorage 草稿。
 */

interface StepLine {
  lineNo: number;
  raw: string;
  op: string;
  obj: Record<string, unknown> | null;
  ms: number;
  startMs: number;
  group: string;
}

const STAGE_W = 1280;
const STAGE_H = 720;
const draftKey = (segmentId: string) => `lucid-draft-${segmentId}`;

function parseScript(text: string) {
  const steps: StepLine[] = [];
  const groups: { name: string; firstStep: number; ms: number }[] = [];
  let group = '';
  let clock = 0;
  text.split('\n').forEach((raw, lineNo) => {
    const t = raw.trim();
    if (t.startsWith('//') || t.startsWith('#')) {
      const m = t.replace(/^\/\/\s*|^#\s*/, '').replace(/=+/g, '').trim();
      if (m) { group = m; groups.push({ name: m, firstStep: steps.length, ms: 0 }); }
      return;
    }
    if (!t) return;
    let obj: Record<string, unknown> | null = null;
    try { obj = JSON.parse(t); } catch { /* 非法行标红 */ }
    const ms = obj ? Math.max(0, declaredStepDuration(obj).ms || 0) : 0;
    steps.push({ lineNo, raw, op: obj ? String(obj.op ?? '?') : '⚠ 解析错误', obj, ms, startMs: clock, group });
    clock += ms;
    if (groups.length) groups[groups.length - 1].ms += ms;
  });
  return { steps, groups, totalMs: clock };
}

function opClass(op: string) {
  if (op.startsWith('claude.')) return 'claude';
  if (op.startsWith('qq.')) return 'qq';
  if (op.startsWith('camera.')) return 'camera';
  if (op === 'subtitle') return 'subtitle';
  if (op.startsWith('audio.')) return 'audio';
  if (op === 'os.countdown') return 'countdown';
  if (op === 'wait') return 'wait';
  if (op === 'type' || op.startsWith('cursor.')) return 'type';
  if (op.startsWith('ie.') || op.startsWith('web.')) return 'web';
  return 'scene';
}

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const NUM_FIELDS = ['ms', 'duration', 'cps', 'holdMs', 'seconds', 'eraseCps', 'hesitateMs', 'afterErasePauseMs', 'readMs', 'typingMs', 'fill', 'maxZoom', 'volume'];
const TEXT_FIELDS = ['text', 'title', 'label', 'message', 'sound', 'src', 'target'];

// 音效库：内置 catalog 全量，中文名 + 分组。试听直放素材文件，插入走 audio 指令。
const SOUND_NAMES: Record<string, string> = {
  'win7-startup': '开机', 'win7-logon': '登录', 'win7-logoff': '注销', 'win7-shutdown': '关机',
  'win7-ding': '叮', 'win7-error': '错误', 'win7-critical': '严重停止', 'win7-exclamation': '感叹',
  'win7-balloon': '气泡提示', 'win7-notify': '通知', 'win7-recycle': '回收站', 'win7-nav': '导航点击',
  'win7-hw-insert': '硬件插入', 'win7-hw-remove': '硬件拔出',
  'qq-msg': 'QQ 消息', 'qq-online': 'QQ 上线', 'qq-system': 'QQ 系统', 'qq-call': 'QQ 来电',
  'key-1': '按键 1', 'key-2': '按键 2', 'key-3': '按键 3', 'key-4': '按键 4', 'key-5': '按键 5',
  'key-space': '空格', 'key-enter': '回车', 'key-backspace': '退格',
  'mouse-down': '鼠标按下', 'mouse-up': '鼠标抬起',
};
const SOUND_GROUPS: { name: string; ids: string[] }[] = [
  { name: 'QQ', ids: Object.keys(SOUND_URLS).filter(id => id.startsWith('qq-')) },
  { name: '系统', ids: Object.keys(SOUND_URLS).filter(id => id.startsWith('win7-')) },
  { name: '键鼠拟音', ids: Object.keys(SOUND_URLS).filter(id => id.startsWith('key-') || id.startsWith('mouse-')) },
];

export default function DesktopDirector() {
  const seg = useSegments();
  const script = seg.active.script;
  const setScript = seg.updateActiveScript;
  const [selected, setSelected] = useState(-1);
  const [rightTab, setRightTab] = useState<'params' | 'audio' | 'assets'>('params');
  const [progress, setProgress] = useState<StageProgress | null>(null);
  const [notice, setNotice] = useState('');
  const [missingAssets, setMissingAssets] = useState<string[]>([]);
  const [writerOpen, setWriterOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [jump, setJump] = useState<{ line: number; nonce: number } | null>(null);
  const [pxPerSec, setPxPerSec] = useState(28);
  const [exporting, setExporting] = useState<number | null>(null);
  const [resolution, setResolution] = useState<'1080p' | '1440p'>('1080p');
  const [insertVolume, setInsertVolume] = useState(0.85);
  const [insertMode, setInsertMode] = useState<'sfx' | 'play'>('sfx');
  const [previewId, setPreviewId] = useState('');
  const draftCheck = useMemo(() => parseDirectorScript(draft), [draft]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const apiRef = useRef<DirectorStageApi | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const exportAbort = useRef<AbortController | null>(null);
  const [stageScale, setStageScale] = useState(0.6);

  const { steps, groups, totalMs } = useMemo(() => parseScript(script), [script]);
  // 当前段开头状态 = 前面段落结尾（断开时为冻结版），播放时倍速预跑，只读
  const prefixMs = useMemo(() => parseScript(seg.prefixScript).totalMs, [seg.prefixScript]);
  const prefixLines = seg.prefixScript ? seg.prefixScript.split('\n').length : 0;
  const combinedScript = seg.prefixScript ? `${seg.prefixScript}\n${script}` : script;
  const wholeMs = useMemo(() => parseScript(seg.wholeScript).totalMs, [seg.wholeScript]);
  const playing = progress?.status === 'playing';
  // 引擎不报 elapsedMs：用当前指令行推算 + 本地时钟插值
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTick(v => v + 1), 250);
    return () => clearInterval(t);
  }, [playing]);
  const lineStartRef = useRef<{ line: number; at: number }>({ line: -1, at: 0 });
  const curStep = progress ? steps.find(s => s.lineNo + 1 + prefixLines === progress.line) : undefined;
  if (progress && lineStartRef.current.line !== progress.line) lineStartRef.current = { line: progress.line, at: Date.now() };
  void tick;
  const elapsed = progress?.elapsedMs ?? (curStep
    ? Math.min(curStep.startMs + curStep.ms, curStep.startMs + (playing ? Date.now() - lineStartRef.current.at : 0))
    : 0);
  const sel = selected >= 0 ? steps[selected] : undefined;
  // 时间线顺序排布：块宽按时长、短块保底宽，累积定位不重叠
  const blockW = steps.map(s => Math.max(44, (s.ms / 1000) * pxPerSec - 3));
  const blockX: number[] = [];
  blockW.reduce((acc, w, i) => { blockX[i] = acc; return acc + w + 3; }, 40);
  const trackW = Math.max(480, (blockX[blockX.length - 1] ?? 40) + (blockW[blockW.length - 1] ?? 0) + 80);
  const playheadX = (() => {
    const i = steps.findIndex(s => elapsed < s.startMs + s.ms);
    if (i < 0) return trackW - 80;
    const s = steps[i];
    return blockX[i] + (s.ms ? ((elapsed - s.startMs) / s.ms) * blockW[i] : 0);
  })();

  // 预加载 MP4 导出模块（14K）：点导出时保存对话框才能在点击手势内立刻弹出，
  // 不然等网络加载完手势过期，浏览器会拦下对话框、看起来像点了没反应
  useEffect(() => {
    const t = setTimeout(() => { void import('../studio/browserMp4').catch(() => { /* 点导出时再报错 */ }); }, 1500);
    return () => clearTimeout(t);
  }, []);

  // 提示自动消失（长提示多留一会儿）
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), notice.length > 40 ? 12000 : 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => { if (writerOpen) localStorage.setItem(draftKey(seg.active.id), draft); }, [draft, writerOpen, seg.active.id]);
  useEffect(() => { setSelected(-1); }, [seg.active.id]);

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

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setStageScale(Math.min(w / STAGE_W, h / STAGE_H));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || !playing) return;
    const x = playheadX;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 120) el.scrollLeft = Math.max(0, x - 80);
  }, [elapsed, playing, playheadX]);

  const runScript = async (text: string, startMs?: number, startPaused?: boolean) => {
    // 舞台 iframe 可能还在加载，等它就绪再播（最多 15 秒）
    for (let i = 0; i < 75 && !apiRef.current; i++) await new Promise(r => setTimeout(r, 200));
    const api = apiRef.current;
    if (!api) { setNotice('舞台加载超时，刷新页面再试'); return; }
    setNotice('');
    const r = await api.run(text, startMs || startPaused ? { startMs, startPaused } : undefined);
    if (r.status === 'failed') setNotice(`第 ${r.line} 行出错：${r.message}`);
  };

  // 点指令块：倍速预跑到这块前面，舞台瞬间显示那一刻的状态，停在这里待播
  const seekStep = (i: number, andPlay = false) => {
    setSelected(i);
    const step = steps[i];
    if (!step || !script.trim()) return;
    if (playing) apiRef.current?.stop();
    void runScript(combinedScript, prefixMs + step.startMs, !andPlay);
  };

  const play = () => {
    const api = apiRef.current;
    if (!api) { setNotice('舞台还没加载好，稍等'); return; }
    if (playing) { api.pause(); return; }
    if (progress?.status === 'paused') { api.resume(); return; }
    if (!script.trim()) { setNotice('先点「写剧本」给这一段粘贴剧本'); return; }
    // 从当前段开头播：前面段落倍速预跑摆好开头状态
    void runScript(combinedScript, prefixMs);
  };

  const playWhole = () => {
    if (!seg.wholeScript.trim()) { setNotice('还没有剧本'); return; }
    if (playing) apiRef.current?.stop();
    void runScript(seg.wholeScript);
  };

  const stop = () => { apiRef.current?.stop(); setProgress(null); };

  const importFile = async (f: File) => {
    const text = await f.text();
    setScript(normalizeToJsonl(text) ?? text);
    setSelected(-1);
    setNotice(`已导入到「${seg.active.name}」`);
  };

  const applyDraft = (andPlay: boolean) => {
    if (!draft.trim()) { setNotice('先粘贴或写剧本'); return; }
    const r = parseDirectorScript(draft);
    if (r.errors.length) { setNotice(`还有 ${r.errors.length} 处错误，先改红字`); return; }
    const text = normalizeToJsonl(draft) ?? draft.replace(/\r\n/g, '\n');
    setDraft(text);
    setScript(text); setSelected(-1); setWriterOpen(false);
    setNotice(`已载入 ${r.steps.length} 条指令到「${seg.active.name}」${seg.segments.length > 1 && seg.activeIndex < seg.segments.length - 1 ? '，后面段落已断开' : ''}`);
    if (andPlay) void runScript(seg.prefixScript ? `${seg.prefixScript}\n${text}` : text, prefixMs);
  };

  const exportJsonl = () => {
    if (!seg.wholeScript.trim()) { setNotice('还没有剧本：先点「写剧本」粘贴，或「导入」剧本文件，再导出'); return; }
    const blob = new Blob([seg.wholeScript], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '剧本.jsonl';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    setNotice(`已导出整集 剧本.jsonl（${seg.segments.length} 段拼接${seg.disconnectedCount ? `，注意 ${seg.disconnectedCount} 段已断开` : ''}），看浏览器下载栏`);
  };

  // MP4 逐帧导出依赖的浏览器能力，逐项查清缺哪项，提示才说得明白
  const mp4Missing = (): string[] => {
    const w = window as Window & { showSaveFilePicker?: unknown };
    const missing: string[] = [];
    if (!window.isSecureContext) missing.push('安全上下文（需 https 打开）');
    if (typeof w.showSaveFilePicker !== 'function') missing.push('保存文件对话框');
    if (!('requestPaint' in document.createElement('canvas')) || !('drawElementImage' in CanvasRenderingContext2D.prototype)) missing.push('逐帧绘制舞台（HTML-in-Canvas）');
    if (typeof OffscreenCanvas !== 'function') missing.push('离屏画布');
    if (typeof VideoEncoder !== 'function' || typeof AudioEncoder !== 'function') missing.push('视频/音频编码（WebCodecs）');
    return missing;
  };

  const exportMp4 = async () => {
    if (exporting !== null && exporting >= 0) { exportAbort.current?.abort(); return; }
    if (exporting !== null) return;
    if (!seg.wholeScript.trim()) { setNotice('还没有剧本：先点「写剧本」粘贴，或「导入」剧本文件，再导出 MP4'); return; }
    if (seg.disconnectedCount) setNotice(`注意：${seg.disconnectedCount} 段已断开，导出按段落现状拼接，开头状态可能对不上`);
    // 素材在 IndexedDB 里，先确保预载完成，缺素材判断才准确（预载早已完成时这里只是微任务，不影响保存对话框手势）
    try {
      await ensureLocalAssets();
    } catch (e) {
      setNotice(`导出不了：本地素材库读取失败（${e instanceof Error ? e.message : String(e)}）。刷新页面再试，素材还在浏览器里`);
      return;
    }
    const missingRefs = missingLocalAssetRefs(seg.wholeScript);
    if (missingRefs.length) {
      setMissingAssets(missingRefs);
      setNotice(`导出不了：剧本引用了还没导入的素材「${missingRefs.join('」「')}」。点这条提示去「素材」导入，名字改成和引用一样再导出`);
      return;
    }
    setMissingAssets([]);
    const missing = mp4Missing();
    if (missing.length) {
      setNotice(`这个浏览器导不了 MP4，缺：${missing.join('、')}。请用最新版 Chrome 或 Edge 打开本页；若已是 Chrome，在地址栏打开 chrome://flags/#canvas-draw-element 设为 Enabled 后重启浏览器再试`);
      return;
    }
    setExporting(-1);
    setNotice('正在准备导出，马上弹出保存位置选择…');
    try {
      const { chooseBrowserMp4, renderBrowserMp4 } = await import('../studio/browserMp4');
      const handle = await chooseBrowserMp4('入戏导演台');
      const controller = new AbortController();
      exportAbort.current = controller;
      setExporting(0);
      setNotice('开始逐帧导出，别关这个页面…');
      // 本地素材引用换成导出舞台能读的地址：图片 dataURL 内联，音频/视频用 blob: 地址不做 base64（见 localAssets）
      const exportScript = await prepareLocalAssetRefsForExport(seg.wholeScript);
      const result = await renderBrowserMp4(
        { preset: '16:9', resolution, stageScale: 'large', quality: 'high', stageBinding: stageBinding('win7'), script: exportScript, baseUrl: null, title: '入戏导演台' },
        [], handle, controller.signal, frames => setExporting(frames),
      );
      setNotice(`MP4 已保存 · ${result.seconds.toFixed(1)} 秒`);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setNotice('已取消导出');
      else if (e instanceof DOMException && e.name === 'SecurityError') setNotice('浏览器拦了保存对话框，再点一次「导出 MP4」试试');
      else {
        const avHint = hasAudioVideoAssetRefs(seg.wholeScript)
          ? '。剧本含本地音频/视频素材，导出走 blob: 地址；若报错是素材地址被预检拦截，说明上游导出通道不认 blob:，需要改上游预检放行同源 blob:，不是素材丢了'
          : '';
        setNotice(`导出失败：${e instanceof Error ? e.message : String(e)}${avHint}`);
      }
    } finally {
      setExporting(null);
      exportAbort.current = null;
    }
  };

  const setLines = (lines: string[]) => setScript(lines.join('\n'));

  const updateField = (step: StepLine, field: string, value: unknown) => {
    if (!step.obj) return;
    const lines = script.split('\n');
    lines[step.lineNo] = JSON.stringify({ ...step.obj, [field]: value });
    setLines(lines);
  };

  const insertLineAfter = (lineNo: number, text: string) => {
    const lines = script.split('\n');
    lines.splice(lineNo + 1, 0, text);
    setLines(lines);
  };

  const deleteStep = (step: StepLine) => {
    const lines = script.split('\n');
    lines.splice(step.lineNo, 1);
    setLines(lines);
    setSelected(-1);
  };

  const moveStep = (from: number, to: number) => {
    if (from === to || !steps[from] || !steps[to]) return;
    const lines = script.split('\n');
    const [moved] = lines.splice(steps[from].lineNo, 1);
    const targetLine = steps[to].lineNo + (steps[from].lineNo < steps[to].lineNo ? 0 : 1);
    lines.splice(targetLine, 0, moved);
    setLines(lines);
    setSelected(to);
  };

  const jumpToStep = (i: number) => {
    const el = trackRef.current;
    if (el && steps[i]) el.scrollLeft = Math.max(0, blockX[i] - 60);
    seekStep(i);
  };

  const previewSound = (id: string) => {
    audioRef.current?.pause();
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const audio = new Audio(base + SOUND_URLS[id as keyof typeof SOUND_URLS]);
    audio.volume = insertVolume;
    audioRef.current = audio;
    setPreviewId(id);
    audio.onended = () => setPreviewId('');
    void audio.play().catch(() => setNotice('试听失败，浏览器拦了自动播放，再点一次'));
  };

  const insertSound = (id: string) => {
    const line = insertMode === 'sfx'
      ? JSON.stringify({ op: 'audio.sfx', sound: id })
      : JSON.stringify({ op: 'audio.play', src: SOUND_URLS[id as keyof typeof SOUND_URLS], id: `sfx-${id}`, volume: insertVolume });
    const after = sel ? sel.lineNo : script.split('\n').length - 1;
    insertLineAfter(after, line);
    setNotice(`已插入 ${SOUND_NAMES[id] ?? id}${sel ? '（在选中指令之后）' : '（在剧本末尾）'}`);
  };

  const selNumFields = sel?.obj ? NUM_FIELDS.filter(f => typeof sel.obj![f] === 'number' || (sel.op === 'wait' && f === 'ms') || ((sel.op === 'type' || sel.op === 'claude.user' || sel.op === 'claude.reply') && f === 'cps') || (sel.op.startsWith('audio.') && f === 'volume')) : [];
  const selTextFields = sel?.obj ? TEXT_FIELDS.filter(f => typeof sel.obj![f] === 'string') : [];

  return (
    <div className="dd-root">
      {notice && (
        <button className="dd-toast" role="status" title={missingAssets.length ? '点一下去「素材」导入' : '点一下关闭'}
          onClick={() => { if (missingAssets.length) setRightTab('assets'); else setNotice(''); }}>{notice}</button>
      )}
      <header className="dd-top">
        <strong className="dd-logo">入戏导演台</strong>
        <span className="dd-dim">{seg.active.name} · {steps.length} 条 · {fmt(totalMs)}（整集 {seg.segments.length} 段 · {fmt(wholeMs)}）</span>
        <span className="dd-spacer" />
        <button className="dd-write" onClick={() => { setDraft(localStorage.getItem(draftKey(seg.active.id)) ?? script); setWriterOpen(true); }}>写剧本</button>
        <button className="dd-chip" onClick={() => fileRef.current?.click()}>导入</button>
        <input ref={fileRef} type="file" accept=".jsonl,.json,.txt" hidden
          onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
        <button className="dd-chip" onClick={exportJsonl}>导出 JSONL</button>
        <select className="dd-chip" value={resolution} onChange={e => setResolution(e.target.value as '1080p' | '1440p')} aria-label="导出分辨率">
          <option value="1080p">1080p</option><option value="1440p">1440p</option>
        </select>
        <button className="dd-export" onClick={() => void exportMp4()}>
          {exporting === null ? '导出 MP4' : exporting < 0 ? '准备导出…' : `导出中 ${exporting} 帧 · 点取消`}
        </button>
      </header>

      <div className="dd-main">
        <aside className="dd-shots">
          <h3>段落</h3>
          <SegmentList api={seg} />
          <button className="dd-chip dd-play-whole" onClick={playWhole}>▶ 播放整集</button>
          <h3 className="dd-shots-h">本段分镜</h3>
          {groups.length === 0 && <p className="dd-dim">剧本里用 // ===== 1-01 标题 ===== 注释划分分镜</p>}
          {groups.map((g, i) => (
            <button key={i} className={`dd-shot${sel && sel.group === g.name ? ' on' : ''}`} onClick={() => jumpToStep(g.firstStep)}>
              <span>{g.name}</span>
              <small>{(g.ms / 1000).toFixed(1)}s</small>
            </button>
          ))}
        </aside>

        <section className="dd-center">
          <div className="dd-stage" ref={stageBoxRef}>
            <div className="dd-stage-frame" style={{ width: STAGE_W * stageScale, height: STAGE_H * stageScale }}>
              <iframe ref={frameRef} src={studioStagePath('preview', 'win7')} title="舞台预览" allow="autoplay"
                width={STAGE_W} height={STAGE_H}
                style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${stageScale})`, transformOrigin: 'top left' }} />
            </div>
          </div>

          <div className="dd-transport">
            <button className="dd-chip" onClick={stop} aria-label="停止">■</button>
            <button className="dd-play" onClick={play} aria-label={playing ? '暂停' : '播放'}>{playing ? '❚❚' : '▶'}</button>
            <span className="dd-time">{fmt(elapsed)} / {fmt(totalMs)}</span>
            {notice && <span className="dd-notice" role="status">{notice}</span>}
            <span className="dd-spacer" />
            <label className="dd-dim">时间线
              <input type="range" min={8} max={90} value={pxPerSec} onChange={e => setPxPerSec(Number(e.target.value))} />
            </label>
          </div>

          <div className="dd-timeline" ref={trackRef}>
            <div className="dd-track" style={{ width: trackW }}>
              {groups.map((g, i) => steps[g.firstStep] && (
                <span key={i} className="dd-group-label" style={{ left: blockX[g.firstStep] }}>{g.name}</span>
              ))}
              <div className="dd-playhead" style={{ left: playheadX }} />
              {steps.length === 0 && <div className="dd-empty">点上方「写剧本」粘贴剧本，这里一行一条指令排成时间线</div>}
              {steps.map((s, i) => (
                <button key={s.lineNo} draggable
                  className={`dd-block dd-${opClass(s.op)}${i === selected ? ' sel' : ''}${progress && progress.line === s.lineNo + 1 + prefixLines ? ' now' : ''}`}
                  style={{ left: blockX[i], width: blockW[i] }}
                  onClick={() => seekStep(i)}
                  onDragStart={e => e.dataTransfer.setData('text/plain', String(i))}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); moveStep(Number(e.dataTransfer.getData('text/plain')), i); }}
                  title={`${s.op} ${(s.ms / 1000).toFixed(1)}s · 点击定位到此处 · 拖动排序`}>
                  <span>{s.op}</span>
                  {s.ms > 0 && <small>{(s.ms / 1000).toFixed(1)}s</small>}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="dd-right">
          <nav className="dd-tabs">
            <button className={rightTab === 'params' ? 'on' : ''} onClick={() => setRightTab('params')}>参数</button>
            <button className={rightTab === 'audio' ? 'on' : ''} onClick={() => setRightTab('audio')}>音效库</button>
            <button className={rightTab === 'assets' ? 'on' : ''} onClick={() => setRightTab('assets')}>素材</button>
          </nav>

          {rightTab === 'params' && (
            sel ? (
              <div className="dd-params">
                <div className="dd-params-head">
                  <strong>{sel.op}</strong>
                  <span className="dd-dim">第 {sel.lineNo + 1} 行{sel.group ? ` · ${sel.group}` : ''}</span>
                </div>
                {selNumFields.map(f => (
                  <label key={f} className="dd-field">
                    <span>{f}</span>
                    {f === 'volume' ? (
                      <span className="dd-volume">
                        <input type="range" min={0} max={1} step={0.01} value={Number(sel.obj![f] ?? 0.85)}
                          onChange={e => updateField(sel, f, Number(e.target.value))} />
                        <em>{Number(sel.obj![f] ?? 0.85).toFixed(2)}</em>
                      </span>
                    ) : (
                      <input type="number" step="any" defaultValue={Number(sel.obj![f] ?? (f === 'cps' ? 5.8 : 0))}
                        key={`${sel.lineNo}-${f}-${String(sel.obj![f])}`}
                        onBlur={e => updateField(sel, f, Number(e.target.value))}
                        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                    )}
                  </label>
                ))}
                {selTextFields.map(f => (
                  <label key={f} className="dd-field dd-field-text">
                    <span>{f}</span>
                    <textarea rows={Math.min(5, Math.ceil(String(sel.obj![f]).length / 24) + 1)} defaultValue={String(sel.obj![f])}
                      key={`${sel.lineNo}-${f}`}
                      onBlur={e => updateField(sel, f, e.target.value)} />
                  </label>
                ))}
                <div className="dd-row-btns">
                  <button className="dd-chip" onClick={() => seekStep(selected, true)}>从此处播放</button>
                  <button className="dd-chip" onClick={() => insertLineAfter(sel.lineNo, sel.raw)}>复制一条</button>
                  <button className="dd-chip dd-danger" onClick={() => deleteStep(sel)}>删除</button>
                </div>
                <details className="dd-raw">
                  <summary>原始 JSON</summary>
                  <code>{sel.raw}</code>
                </details>
              </div>
            ) : (
              <div className="dd-params">
                <p className="dd-dim">点时间线上的指令块，在这里改停顿、打字速度、音量等参数。</p>
                <dl className="dd-stats">
                  <div><dt>总时长</dt><dd>{fmt(totalMs)}</dd></div>
                  <div><dt>指令</dt><dd>{steps.length} 条</dd></div>
                  <div><dt>分镜</dt><dd>{groups.length} 个</dd></div>
                </dl>
              </div>
            )
          )}

          {rightTab === 'assets' && <AssetLibrary onNotice={setNotice} missing={missingAssets} />}

          {rightTab === 'audio' && (
            <div className="dd-audiolib">
              <div className="dd-audio-ctl">
                <label className="dd-field">
                  <span>插入方式</span>
                  <select value={insertMode} onChange={e => setInsertMode(e.target.value as 'sfx' | 'play')}>
                    <option value="sfx">audio.sfx 内置音效</option>
                    <option value="play">audio.play 带音量</option>
                  </select>
                </label>
                <label className="dd-field">
                  <span>音量</span>
                  <span className="dd-volume">
                    <input type="range" min={0} max={1} step={0.01} value={insertVolume} onChange={e => setInsertVolume(Number(e.target.value))} />
                    <em>{insertVolume.toFixed(2)}</em>
                  </span>
                </label>
                <p className="dd-dim">点「插入」加到{sel ? '选中指令之后' : '剧本末尾'}；sfx 音量固定，要调音量选 audio.play。</p>
              </div>
              {SOUND_GROUPS.map(g => (
                <div key={g.name} className="dd-sound-group">
                  <h4>{g.name}</h4>
                  {g.ids.map(id => (
                    <div key={id} className="dd-sound">
                      <span className="dd-sound-name">{SOUND_NAMES[id] ?? id}<small>{id}</small></span>
                      <button className="dd-chip" onClick={() => previewSound(id)}>{previewId === id ? '♪…' : '试听'}</button>
                      <button className="dd-chip dd-insert" onClick={() => insertSound(id)}>插入</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {writerOpen && (
        <div className="dd-writer-backdrop" role="dialog" aria-label="写剧本">
          <div className="dd-writer">
            <header>
              <strong>写剧本 · {seg.active.name}</strong>
              <span className="dd-dim">{seg.activeIndex === 0 ? '开头：桌面初始状态' : seg.active.linked ? '开头承接上一段结尾，只读' : '已断开，开头冻结'}</span>
              <span className={draftCheck.errors.length ? 'dd-bad' : 'dd-good'}>
                {draft.trim() ? (draftCheck.errors.length ? `${draftCheck.errors.length} 处错误` : `校验通过 · ${draftCheck.steps.length} 条`) : '粘贴 JSONL，一行一条'}
              </span>
              <span className="dd-spacer" />
              <button className="dd-chip" onClick={() => setWriterOpen(false)}>关闭</button>
            </header>
            <LineWriter value={draft} onChange={setDraft} autoFocus jump={jump}
              errorLines={new Set(draftCheck.errors.map(e => e.line))}
              placeholder={'这一段的剧本粘贴到这里，一行一条指令\n// 注释行可以保留\n{"op":"wait","ms":1000}'} />
            {draftCheck.errors.length > 0 && (
              <div className="dd-writer-errors">
                {draftCheck.errors.slice(0, 20).map((e, i) => (
                  <button key={i} className="dd-err-row" onClick={() => setJump({ line: e.line, nonce: Date.now() })}>
                    <code>第{e.line}行</code>{e.message}
                  </button>
                ))}
                {draftCheck.errors.length > 20 && <div>…还有 {draftCheck.errors.length - 20} 处</div>}
              </div>
            )}
            <footer>
              <button className="dd-chip" onClick={() => setDraft('')}>清空</button>
              <button className="dd-chip" onClick={() => applyDraft(false)}>载入本段</button>
              <button className="dd-export" onClick={() => applyDraft(true)}>载入并播放本段</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
