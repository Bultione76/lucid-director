import React, { useEffect, useRef, useState } from 'react';
import './claude.css';

// 字体动态注入：加载失败只回退系统字体，不拖垮舞台
if (typeof document !== 'undefined' && !document.querySelector('link[data-claude-fonts]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.claudeFonts = '1';
  link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=Noto+Sans+SC:wght@400;500&family=Noto+Serif+SC:wght@400;600&display=swap';
  document.head.appendChild(link);
}

/**
 * Claude 对话窗 + 倒计时插件（《灯架倒下》魔改组件）。
 * 现代扁平毛玻璃圆角窗，与 Win7 桌面形成未来感对比。
 * 字体：正文衬线（Source Serif 4 / Noto Serif SC 近似 Anthropic Serif），
 * 界面与气泡无衬线（Inter / Noto Sans SC 近似 Anthropic Sans）。
 */

export interface ClaudeMessage {
  id: string;
  role: 'user' | 'claude';
  text: string;
  streaming?: boolean;
}

export interface ClaudeState {
  open: boolean;
  /** 最小化：窗口隐藏但对话/草稿/状态条全保留，claude.open 恢复。 */
  minimized: boolean;
  zIndex: number;
  messages: ClaudeMessage[];
  status: string | null;
  draft: string;
  notify: { id: string; title: string; message: string } | null;
}

export const INITIAL_CLAUDE_STATE: ClaudeState = {
  open: false,
  minimized: false,
  zIndex: 0,
  messages: [],
  status: null,
  draft: '',
  notify: null,
};

export interface CountdownState {
  label: string;
  /** 剩余秒数（设置时刻的值），组件内按真实时间走秒 */
  seconds: number;
  /** 设置时刻的 performance.now()，走秒基准 */
  setAt: number;
  visible: boolean;
}

// 官方 Claude 星芒 logo（Anthropic Claude Spark，颜色 #d97757）
const SPARK_PATH =
  'm19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z';

export function ClaudeSpark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path fill="#d97757" d={SPARK_PATH} />
    </svg>
  );
}

export function ClaudeWindow({ state, onFocus, onMinimize }: { state: ClaudeState; onFocus: () => void; onMinimize?: () => void }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastText = state.messages[state.messages.length - 1]?.text ?? '';
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages.length, lastText, state.status]);

  if (!state.open || state.minimized) return null;
  return (
    <div
      className="claude-win"
      style={{ zIndex: state.zIndex }}
      data-director-id="claude.window"
      onMouseDown={onFocus}
    >
      <div className="claude-head">
        <ClaudeSpark className="claude-logo" />
        <b>Claude</b>
        <button
          type="button"
          className="claude-minimize"
          data-director-id="claude.window.minimize"
          aria-label="最小化"
          title="最小化"
          onClick={(e) => {
            e.stopPropagation();
            onMinimize?.();
          }}
        >
          −
        </button>
      </div>
      <div className="claude-body" ref={bodyRef}>
        {state.messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="claude-me" data-director-id="claude.lastMsg">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="claude-reply" data-director-id="claude.lastMsg">
              {m.text}
              {m.streaming && <span className="claude-cursor" />}
            </div>
          ),
        )}
        {state.status && (
          <div className="claude-status" data-director-id="claude.status">
            <ClaudeSpark className="claude-logo claude-logo-thinking" />
            <span>
              {state.status}
              <span className="claude-dots" />
            </span>
          </div>
        )}
      </div>
      <div className="claude-input" data-director-id="claude.input">
        <span className={state.draft ? 'claude-draft' : 'claude-placeholder'}>
          {state.draft || '给 Claude 发消息…'}
          {state.draft && <span className="claude-caret" />}
        </span>
        <div className={`claude-send${state.draft ? ' ready' : ''}`}>↑</div>
      </div>
    </div>
  );
}

export function ClaudeNotify({ notify, onOpen }: { notify: ClaudeState['notify']; onOpen?: () => void }) {
  if (!notify) return null;
  return (
    <div
      key={notify.id}
      className="claude-notify"
      data-director-id="claude.notify"
      role="button"
      title="打开 Claude"
      onClick={() => onOpen?.()}
    >
      <ClaudeSpark className="claude-logo" />
      <div>
        <b>{notify.title}</b>
        <small>{notify.message}</small>
      </div>
    </div>
  );
}

function fmtCountdown(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function CountdownWidget({ countdown }: { countdown: CountdownState | null }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!countdown?.visible) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 250);
    return () => window.clearInterval(t);
  }, [countdown?.visible, countdown?.setAt]);
  if (!countdown?.visible) return null;
  const remain = countdown.seconds - (performance.now() - countdown.setAt) / 1000;
  return (
    <div className="os-countdown" data-director-id="os.countdown">
      <span className="os-countdown-label">{countdown.label}</span>
      <span className="os-countdown-time">{fmtCountdown(remain)}</span>
    </div>
  );
}
