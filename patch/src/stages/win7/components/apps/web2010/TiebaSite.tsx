import React, { useMemo, useState } from 'react';
import type { Web2010SiteProps } from './types';

/* 百度贴吧 2011 经典版保真重做：蓝白配色、宋体小字、吧横幅、右侧吧信息栏、楼层 */

interface TiebaSubReply {
  id: string;
  author: string;
  text: string;
  time: string;
}

interface TiebaFloor {
  floor: number;
  author: string;
  level: string;
  ip: string;
  text: string;
  time: string;
  lzl: TiebaSubReply[];
}

interface TiebaThread {
  id: string;
  bar: string;
  title: string;
  author: string;
  lastReply: string;
  lastTime: string;
  replyCount?: number;
  pinned?: boolean;
  good?: boolean;
  floors: TiebaFloor[];
}

const HOT_BARS = [
  { name: '402宿舍', members: '1,284', posts: '18,920', desc: '老校区西楼 402 宿舍档案与回忆交流吧', owner: '西楼夜读', mods: '401下铺、宿管大爷的猫' },
  { name: '穿越火线', members: '428,910', posts: '9,412,005', desc: '三亿鼠标的枪战梦想 · CF 玩家官方贴吧', owner: '☆葬爱★狙神', mods: '网吧五连坐' },
  { name: '李毅', members: '612,340', posts: '24,881,900', desc: '百度卢浮宫 · 帝吧出征', owner: '内涵帝2010', mods: '打酱油路过' },
  { name: '周杰伦', members: '519,820', posts: '15,204,110', desc: '2010 新专辑《跨时代》热议中', owner: '七里香的夏天', mods: '雨下一整晚' },
  { name: '鬼故事', members: '198,420', posts: '3,841,200', desc: '深夜胆小勿入，分享身边的真实灵异经历', owner: '夜半敲门声', mods: '胆小勿入君' },
  { name: '魔兽世界', members: '384,120', posts: '11,290,340', desc: '巫妖王之怒国服交流基地', owner: '艾泽拉斯的风', mods: '部落猪' },
];

const ambient = (
  id: string, bar: string, title: string, author: string, lastReply: string, lastTime: string, replyCount: number, good = false,
): TiebaThread => ({
  id, bar, title, author, lastReply, lastTime, replyCount, good,
  floors: [{ floor: 1, author, level: '吧友 Lv.4', ip: '218.89.14.*', time: `2010-10-18 ${lastTime}`, text: title.replace(/^【[^】]*】/, ''), lzl: [] }],
});

const INITIAL_THREADS: TiebaThread[] = [
  {
    id: 'tb-402-1',
    bar: '402宿舍',
    title: '【求助】昨晚两点多402那边又响了，可是那间明明从去年就锁着啊',
    author: '西楼夜读',
    lastReply: '118.122.45.*',
    lastTime: '22:08',
    replyCount: 86,
    pinned: true,
    good: true,
    floors: [
      {
        floor: 1,
        author: '西楼夜读',
        level: '吧友 Lv.5',
        ip: '218.89.14.*',
        time: '2010-10-18 21:12',
        text: '坐标老校区西楼四层。昨晚戴着耳机挂迅雷下东西，两点二十左右突然听到隔壁402传来老式CRT显示器开机“啪”的一声，接着是鼠标连点声。\n\n问题是402去年暑假搬走以后宿管就把铁锁挂上了啊！有没有同楼层的兄弟也听到了？',
        lzl: [
          { id: 'l1', author: '401下铺', text: '我也听到了，还以为是403打CF没戴耳机……', time: '21:19' },
          { id: 'l2', author: '西楼夜读', text: '回复 401下铺：403昨天全宿舍去网吧包夜了！', time: '21:21' },
        ],
      },
      {
        floor: 2,
        author: '宿管大爷的猫',
        level: '铁杆 Lv.7',
        ip: '202.108.22.*',
        time: '2010-10-18 21:27',
        text: '听说去年毕业的学长留了个旧移动硬盘在柜子顶上，里面有个 402_backup 压缩包一直没带走。不过大概率是楼上水管或者空调外机共振吧，楼主别自己吓自己。',
        lzl: [],
      },
      {
        floor: 3,
        author: '118.122.45.*',
        level: '匿名用户',
        ip: '118.122.45.*',
        time: '2010-10-18 22:08',
        text: '前排留名，千万别去动那个 99.8% 的备份文件。',
        lzl: [],
      },
    ],
  },
  ambient('tb-402-2', '402宿舍', '【公告】西楼四层热水供应时间调整，晚上十一点以后就没了', '宿管大爷的猫', '401下铺', '21:47', 34, true),
  ambient('tb-402-3', '402宿舍', '求购二手CRT显示器一台，17寸纯平的就行，价格好商量', '网吧五连坐', '西楼夜读', '21:31', 12),
  ambient('tb-402-4', '402宿舍', '谁把我挂阳台的球鞋收走了？？白色安踏，速还！！', '403上铺', '打酱油路过', '21:05', 47),
  ambient('tb-402-5', '402宿舍', '【讨论】校园网晚上十一点断网到底能不能投诉', '七里香的夏天', '内涵帝2010', '20:52', 129),
  ambient('tb-402-6', '402宿舍', '西楼楼下小卖部的烤肠涨到一块五了，物价啊', '401下铺', '403上铺', '20:18', 58),
  ambient('tb-402-7', '402宿舍', '【转】去年402学长毕业前拍的宿舍合影，找找有没有认识的', '西楼夜读', '宿管大爷的猫', '19:44', 203, true),
  ambient('tb-402-8', '402宿舍', '凌晨四点被楼上拖椅子的声音吵醒，我真的会谢', '雨下一整晚', '401下铺', '18:26', 76),
  ambient('tb-402-9', '402宿舍', '有没有人捡到一张饭卡，卡套是蓝色的，里面还有三十多块', '打酱油路过', '西楼夜读', '17:59', 9),
  ambient('tb-402-10', '402宿舍', '【水】今天食堂二楼的麻辣香锅排了四十分钟', '内涵帝2010', '七里香的夏天', '17:12', 64),
  ambient('tb-402-11', '402宿舍', '求助：宿舍限电800W，热得快到底能不能用', '403上铺', '宿管大爷的猫', '16:37', 91),
  {
    id: 'tb-cf-1',
    bar: '穿越火线',
    title: '【讨论】沙漠灰A大对狙，AWM-A 和大炮你们更习惯哪把？',
    author: '☆葬爱★狙神',
    lastReply: '网吧五连坐',
    lastTime: '21:54',
    replyCount: 342,
    good: true,
    floors: [
      {
        floor: 1,
        author: '☆葬爱★狙神',
        level: '少尉 Lv.8',
        ip: '123.112.88.*',
        time: '2010-10-18 19:40',
        text: '刚刚充了30块Q币，在纠结买7天巴雷特还是续一个月迷彩狙。平时主要打爆破沙漠灰和黑色城镇，求大佬推荐！',
        lzl: [],
      },
      {
        floor: 2,
        author: '网吧五连坐',
        level: '中士 Lv.4',
        ip: '124.205.12.*',
        time: '2010-10-18 21:54',
        text: '爆破肯定迷彩狙啊，切枪快、移动稳，大炮太重了，守A门穿箱子还行。',
        lzl: [],
      },
    ],
  },
  ambient('tb-cf-2', '穿越火线', '【视频】运输船1V5残局，这波操作我能吹一年', '网吧五连坐', '☆葬爱★狙神', '21:20', 518, true),
  ambient('tb-cf-3', '穿越火线', '新出的黄金M4到底值不值得抽？已充200的进来聊聊', '打酱油路过', '内涵帝2010', '20:47', 764),
  {
    id: 'tb-jay-1',
    bar: '周杰伦',
    title: '《跨时代》里《烟花易冷》循环了整整一个星期，太神了！',
    author: '七里香的夏天',
    lastReply: '雨下一整晚',
    lastTime: '20:31',
    replyCount: 456,
    good: true,
    floors: [
      {
        floor: 1,
        author: '七里香的夏天',
        level: '杰迷 Lv.9',
        ip: '58.60.19.*',
        time: '2010-10-18 18:15',
        text: '“雨纷纷，旧故里草木深”——方文山这次的词配上杰伦的假音真的绝了，刚才用迅雷下了 FLAC 无损版，QQ音乐听得鸡皮疙瘩起来了。',
        lzl: [],
      },
    ],
  },
  ambient('tb-jay-2', '周杰伦', '【求资源】超时代演唱会上海站饭拍，有没有高清的', '雨下一整晚', '七里香的夏天', '19:58', 287),
  {
    id: 'tb-ly-1',
    bar: '李毅',
    title: '【水贴】天亮了，今天是 2010 年 10 月 18 日，祝吧友们一切顺利',
    author: '内涵帝2010',
    lastReply: '打酱油路过',
    lastTime: '21:10',
    replyCount: 1024,
    floors: [
      {
        floor: 1,
        author: '内涵帝2010',
        level: '大帝 Lv.10',
        ip: '61.135.169.*',
        time: '2010-10-18 08:00',
        text: '我的护球像亨利！进来签个到，顺便问一句你们今晚吃啥？',
        lzl: [],
      },
    ],
  },
  ambient('tb-ly-2', '李毅', '贾君鹏你妈妈喊你回家吃饭——一周年了，吧友们还记得吗', '打酱油路过', '内涵帝2010', '20:02', 2048, true),
];

const AVATAR_HUES = [210, 16, 140, 265, 330, 45, 185, 95];
const hueOf = (name: string) => AVATAR_HUES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_HUES.length];
const lvOf = (level: string) => {
  const m = level.match(/Lv\.(\d+)/);
  return m ? Number(m[1]) : 1;
};

const TB_CSS = `
.w10-tb{font-family:Arial,'SimSun','宋体',sans-serif;font-size:12px;color:#333;background:#fff}
.w10-tb a,.w10-tb .w10-tb-link{color:#0000cc}
.w10-tb-top{height:22px;line-height:22px;padding:0 10px;display:flex;justify-content:space-between;border-bottom:1px solid #e5e5e5;background:#fafafa;color:#666}
.w10-tb-top .sep{color:#ccc;margin:0 6px}
.w10-tb-wrap{width:980px;max-width:100%;margin:0 auto;padding:0 6px;box-sizing:border-box}
.w10-tb-hd{display:flex;align-items:flex-end;gap:18px;padding:14px 0 10px}
.w10-tb-logo{display:flex;align-items:center;gap:2px;cursor:var(--w7-cur-pointer,pointer);flex-shrink:0}
.w10-tb-logo-txt{font-size:26px;font-weight:700;color:#2b5cb8;letter-spacing:2px;font-family:'SimHei','黑体',sans-serif;line-height:1}
.w10-tb-search-tabs{display:flex;gap:12px;margin-bottom:5px;font-size:13px}
.w10-tb-search-tabs b{color:#000}
.w10-tb-kw{width:340px;height:26px;border:1px solid #7f9db9;padding:0 6px;font-size:14px;box-sizing:border-box;outline:none}
.w10-tb-kw:focus{border-color:#2b66c3}
.w10-tb-btn{height:26px;padding:0 14px;font-size:13px;color:#1f4c94;background:linear-gradient(180deg,#f4f9ff,#cfe2f6);border:1px solid #8fb3dc;cursor:var(--w7-cur-pointer,pointer)}
.w10-tb-btn:hover{background:linear-gradient(180deg,#eaf3ff,#bcd6f2)}
.w10-tb-btn-main{color:#fff;background:linear-gradient(180deg,#5b9bd5,#2b66c3);border-color:#1f4c94;font-weight:700}
.w10-tb-btn-main:hover{background:linear-gradient(180deg,#4a8ac8,#245aae)}
.w10-tb-banner{display:flex;gap:14px;border:1px solid #c3d8f0;background:linear-gradient(180deg,#f7fbff,#e3eefb);padding:12px 16px}
.w10-tb-bar-ava{width:72px;height:72px;flex-shrink:0;border:1px solid #b5cde8;background:linear-gradient(160deg,#7db3e8,#2b66c3);color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;font-family:'SimHei',sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.35)}
.w10-tb-bar-name{font-size:22px;font-weight:700;color:#1d4c9c;font-family:'SimHei','黑体',sans-serif}
.w10-tb-follow{margin-left:14px;height:24px;padding:0 12px;font-size:12px;color:#fff;background:linear-gradient(180deg,#f7a53c,#e87d0d);border:1px solid #c96a06;cursor:var(--w7-cur-pointer,pointer);vertical-align:3px}
.w10-tb-follow.on{background:linear-gradient(180deg,#fdfdfd,#e8e8e8);color:#666;border-color:#bbb}
.w10-tb-stat{color:#555;margin-top:4px}
.w10-tb-stat b{color:#cc0000;font-family:Arial}
.w10-tb-desc{color:#666;margin-top:4px}
.w10-tb-nav{display:flex;align-items:center;background:linear-gradient(180deg,#4a86c8,#2b66c3);border:1px solid #1f4c94;margin-top:8px}
.w10-tb-navtab{padding:7px 20px;border:none;background:transparent;color:#fff;font-size:14px;font-weight:700;cursor:var(--w7-cur-pointer,pointer);border-right:1px solid rgba(255,255,255,.25)}
.w10-tb-navtab.active{background:#fff;color:#1d4c9c}
.w10-tb-nav .sp{flex:1}
.w10-tb-nav .inbar{color:#dbe9fa;font-size:12px;padding-right:12px}
.w10-tb-main{display:flex;gap:14px;align-items:flex-start}
.w10-tb-left{flex:1;min-width:0}
.w10-tb-side{width:212px;flex-shrink:0;margin-top:10px}
.w10-tb-box{border:1px solid #c3d8f0;margin-bottom:10px}
.w10-tb-box-h{background:linear-gradient(180deg,#f2f7fd,#dcebf9);border-bottom:1px solid #c3d8f0;color:#1d4c9c;font-weight:700;padding:6px 10px;font-size:13px}
.w10-tb-box-b{padding:8px 10px;line-height:22px;color:#555}
.w10-tb-table{width:100%;border-collapse:collapse;border:1px solid #d5e2f2;border-top:none}
.w10-tb-table th{background:#f4f8fd;color:#666;font-weight:400;padding:5px 8px;border-bottom:1px solid #d5e2f2;text-align:left}
.w10-tb-table td{padding:7px 8px;border-bottom:1px dotted #d9e2ec;vertical-align:middle}
.w10-tb-table tr:hover td{background:#f6faff}
.w10-tb-rep{text-align:center;color:#2b66c3;font-family:Arial}
.w10-tb-title{font-size:14px}
.w10-tb-tag{font-size:12px;margin-right:4px}
.w10-tb-tag.top{color:#cc0000;font-weight:700;background:transparent}
.w10-tb-tag.good{color:#fff;background:#e87d0d;padding:0 3px;border-radius:2px;font-size:11px}
.w10-tb-page{display:flex;gap:4px;align-items:center;padding:10px 2px;color:#666}
.w10-tb-page span,.w10-tb-page button{border:1px solid #c3d8f0;background:#fff;color:#0000cc;padding:2px 8px;font-size:12px;cursor:var(--w7-cur-pointer,pointer)}
.w10-tb-page .cur{background:#2b66c3;color:#fff;border-color:#2b66c3;font-weight:700}
.w10-tb-form{margin-top:6px;background:#f5f8fc;border:1px solid #d5e2f2;padding:12px 14px}
.w10-tb-form h4{margin:0 0 8px;color:#1d4c9c;font-size:14px}
.w10-tb-input{width:100%;height:26px;border:1px solid #b5cde8;padding:0 6px;margin-bottom:8px;box-sizing:border-box;font-size:13px}
.w10-tb-textarea{width:100%;border:1px solid #b5cde8;padding:6px;margin-bottom:8px;box-sizing:border-box;font-family:inherit;font-size:13px;resize:vertical}
.w10-tb-thread-hd{border:1px solid #b5cde8;background:#f2f7fd;padding:9px 12px;display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:10px}
.w10-tb-thread-title{font-size:16px;font-weight:700;color:#000}
.w10-tb-post{display:flex;border:1px solid #d5e2f2;border-top:none;background:#fff}
.w10-tb-author{width:140px;flex-shrink:0;background:#f5f7fa;border-right:1px solid #e1e8f2;padding:14px 10px;text-align:center}
.w10-tb-ava{width:72px;height:72px;margin:0 auto 7px;border:1px solid #c9d6e8;display:flex;align-items:center;justify-content:center;color:#fff;font-size:26px;font-weight:700;font-family:'SimHei',sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.3)}
.w10-tb-aname{font-weight:700;font-size:13px}
.w10-tb-lv{display:inline-block;margin-top:5px;color:#fff;font-size:11px;padding:1px 6px;border-radius:2px;background:linear-gradient(180deg,#8fc3e8,#4a86c8)}
.w10-tb-lv.hi{background:linear-gradient(180deg,#f7c65c,#e89b0d)}
.w10-tb-op{display:inline-block;margin-left:4px;background:#2f7bd1;color:#fff;font-size:11px;padding:1px 4px;border-radius:2px}
.w10-tb-body{flex:1;min-width:0;padding:14px 18px 10px;display:flex;flex-direction:column;justify-content:space-between;min-height:130px}
.w10-tb-text{font-size:14px;line-height:26px;color:#222;white-space:pre-wrap;word-break:break-all}
.w10-tb-foot{margin-top:14px;display:flex;justify-content:flex-end;gap:14px;color:#888}
.w10-tb-lzl{margin-top:10px;background:#f7f8fa;border:1px solid #e6ebf2;padding:6px 12px}
.w10-tb-lzl-item{padding:5px 0;border-bottom:1px dotted #d7e0eb;line-height:19px}
.w10-tb-foot-note{text-align:center;color:#999;line-height:22px;padding:18px 0 6px;border-top:1px solid #e5e5e5;margin-top:16px}
.w10-tb-hot{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid #c3d8f0}
.w10-tb-hot>div{padding:10px 14px;border-right:1px dotted #c3d8f0;border-bottom:1px dotted #c3d8f0;cursor:var(--w7-cur-pointer,pointer)}
.w10-tb-hot>div:hover{background:#f6faff}
`;

export const TiebaSite: React.FC<Web2010SiteProps> = ({ onNavigate, initialQuery = '' }) => {
  const [threads, setThreads] = useState<TiebaThread[]>(INITIAL_THREADS);
  const [barInput, setBarInput] = useState(initialQuery);
  const [currentBar, setCurrentBar] = useState<string | null>(initialQuery ? initialQuery : '402宿舍');
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null);
  const [onlyOp, setOnlyOp] = useState(false);
  const [barTab, setBarTab] = useState<'all' | 'good'>('all');
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [replyText, setReplyText] = useState('');
  const [lzlDraft, setLzlDraft] = useState<Record<number, string>>({});

  const currentBarMeta = useMemo(
    () =>
      HOT_BARS.find((b) => b.name === currentBar) ?? {
        name: currentBar || '402宿舍',
        members: '428',
        posts: '2,109',
        desc: `欢迎来到 ${currentBar} 吧，理性讨论、文明发帖。`,
        owner: '—',
        mods: '—',
      },
    [currentBar],
  );

  const barThreads = useMemo(() => {
    const list = threads.filter((t) => (currentBar ? t.bar === currentBar : true));
    return barTab === 'good' ? list.filter((t) => t.good) : list;
  }, [threads, currentBar, barTab]);

  const currentThread = useMemo(
    () => threads.find((t) => t.id === currentThreadId) ?? null,
    [threads, currentThreadId],
  );

  const handleEnterBar = (name: string) => {
    const clean = name.trim().replace(/吧$/, '');
    if (!clean) return;
    setCurrentBar(clean);
    setCurrentThreadId(null);
    setBarTab('all');
    setBarInput(clean);
  };

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim() || !currentBar) return;
    const t: TiebaThread = {
      id: `tb-${Date.now()}`,
      bar: currentBar,
      title: newTitle.trim(),
      author: 'Administrator',
      lastReply: 'Administrator',
      lastTime: '刚刚',
      replyCount: 0,
      floors: [
        {
          floor: 1,
          author: 'Administrator',
          level: '吧友 Lv.2',
          ip: '192.168.1.*',
          time: '2010-10-18 22:16',
          text: newBody.trim(),
          lzl: [],
        },
      ],
    };
    setThreads((prev) => [t, ...prev]);
    setNewTitle('');
    setNewBody('');
  };

  const handleAddFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !currentThread) return;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== currentThread.id) return t;
        const nextFloor: TiebaFloor = {
          floor: t.floors.length + 1,
          author: 'Administrator',
          level: '吧友 Lv.2',
          ip: '192.168.1.*',
          time: '2010-10-18 22:17',
          text: replyText.trim(),
          lzl: [],
        };
        return { ...t, lastReply: 'Administrator', lastTime: '刚刚', floors: [...t.floors, nextFloor] };
      }),
    );
    setReplyText('');
  };

  const handleAddLzl = (floorNum: number) => {
    const text = (lzlDraft[floorNum] || '').trim();
    if (!text || !currentThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== currentThread.id
          ? t
          : {
              ...t,
              floors: t.floors.map((f) =>
                f.floor !== floorNum
                  ? f
                  : {
                      ...f,
                      lzl: [...f.lzl, { id: `l-${Date.now()}`, author: 'Administrator', text, time: '刚刚' }],
                    },
              ),
            },
      ),
    );
    setLzlDraft((prev) => ({ ...prev, [floorNum]: '' }));
  };

  const threadRow = (t: TiebaThread, showBar: boolean) => (
    <tr key={t.id}>
      <td className="w10-tb-rep">{t.replyCount ?? t.floors.length - 1}</td>
      {showBar && (
        <td>
          <button type="button" className="w10-tb-link" onClick={() => handleEnterBar(t.bar)}>
            {t.bar}吧
          </button>
        </td>
      )}
      <td>
        {t.pinned && <span className="w10-tb-tag top">[置顶]</span>}
        {t.good && <span className="w10-tb-tag good">精</span>}
        <button
          type="button"
          className="w10-tb-link w10-tb-title"
          onClick={() => {
            setCurrentBar(t.bar);
            setCurrentThreadId(t.id);
            setOnlyOp(false);
          }}
        >
          {t.title}
        </button>
      </td>
      <td style={{ color: '#666' }}>{t.author}</td>
      {!showBar && <td style={{ color: '#666' }}>{t.lastReply}</td>}
      <td style={{ color: '#888' }}>{t.lastTime}</td>
    </tr>
  );

  const pager = (
    <div className="w10-tb-page">
      <span>首页</span>
      <span>上一页</span>
      <span className="cur">1</span>
      <button type="button">2</button>
      <button type="button">3</button>
      <button type="button">4</button>
      <button type="button">5</button>
      <span>…</span>
      <button type="button">下一页</button>
      <button type="button">尾页</button>
    </div>
  );

  const sidebar = (
    <div className="w10-tb-side">
      <div className="w10-tb-box">
        <div className="w10-tb-box-h">本吧信息</div>
        <div className="w10-tb-box-b">
          <div>吧主：<span style={{ color: '#0000cc' }}>{currentBarMeta.owner}</span></div>
          <div>小吧主：{currentBarMeta.mods}</div>
          <div>会员：<b style={{ color: '#cc0000' }}>{currentBarMeta.members}</b> 人</div>
          <div>贴子：<b style={{ color: '#cc0000' }}>{currentBarMeta.posts}</b> 篇</div>
          <div style={{ color: '#888' }}>{currentBarMeta.desc}</div>
        </div>
      </div>
      <div className="w10-tb-box">
        <div className="w10-tb-box-h">友情贴吧</div>
        <div className="w10-tb-box-b">
          {HOT_BARS.filter((b) => b.name !== currentBar).map((b) => (
            <div key={b.name}>
              <button type="button" className="w10-tb-link" onClick={() => handleEnterBar(b.name)}>
                {b.name}吧
              </button>
              <span style={{ color: '#999' }}>（{b.members}）</span>
            </div>
          ))}
        </div>
      </div>
      <div className="w10-tb-box">
        <div className="w10-tb-box-h">贴吧热议榜</div>
        <div className="w10-tb-box-b">
          {['贾君鹏回家吃饭', '帝吧出征', '烟花易冷', '沙漠灰对狙', '校园网断网'].map((s, i) => (
            <div key={s}>
              <span style={{ color: i < 3 ? '#cc0000' : '#888', fontFamily: 'Arial', marginRight: 6 }}>{i + 1}</span>
              {s}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="w10-tb">
      <style>{TB_CSS}</style>
      <div className="w10-tb-top">
        <div>
          <button type="button" className="w10-tb-link" onClick={() => onNavigate('baidu')}>百度首页</button>
          <span className="sep">|</span>
          <button type="button" className="w10-tb-link" onClick={() => onNavigate('hao123')}>hao123</button>
          <span className="sep">|</span>
          <span>贴吧</span>
          <span className="sep">|</span>
          <span>知道</span>
          <span className="sep">|</span>
          <span>百科</span>
        </div>
        <div>
          <span style={{ color: '#333' }}>Administrator</span>
          <span className="sep">|</span>
          <span>我的i贴吧</span>
          <span className="sep">|</span>
          <span>消息(0)</span>
          <span className="sep">|</span>
          <span>设置</span>
          <span className="sep">|</span>
          <span>退出</span>
        </div>
      </div>

      <div className="w10-tb-wrap">
        <div className="w10-tb-hd">
          <div
            className="w10-tb-logo"
            onClick={() => {
              setCurrentBar(null);
              setCurrentThreadId(null);
            }}
          >
            <img src="/web2010/baidu_logo_sm.gif" alt="百度" height={40} />
            <span className="w10-tb-logo-txt">贴吧</span>
          </div>
          <div>
            <div className="w10-tb-search-tabs">
              {['新闻', '网页', '贴吧', '知道', 'MP3', '图片', '视频', '地图'].map((tab) =>
                tab === '贴吧' ? (
                  <b key={tab}>{tab}</b>
                ) : (
                  <button key={tab} type="button" className="w10-tb-link" onClick={() => onNavigate('baidu')}>
                    {tab}
                  </button>
                ),
              )}
            </div>
            <form
              style={{ display: 'flex', gap: 6, alignItems: 'center' }}
              onSubmit={(e) => {
                e.preventDefault();
                handleEnterBar(barInput);
              }}
            >
              <input
                type="text"
                className="w10-tb-kw"
                value={barInput}
                onChange={(e) => setBarInput(e.target.value)}
                placeholder="输入贴吧名，如 402宿舍、李毅、穿越火线"
              />
              <button type="submit" className="w10-tb-btn w10-tb-btn-main">进入贴吧</button>
              <button
                type="button"
                className="w10-tb-btn"
                onClick={() => onNavigate('baidu', `${barInput || ''} 贴吧`.trim())}
              >
                贴吧搜索
              </button>
              <span style={{ color: '#0000cc' }}>高级搜索</span>
            </form>
          </div>
        </div>

        {/* 贴吧首页 */}
        {!currentBar && !currentThread && (
          <div>
            <div style={{ fontWeight: 700, color: '#1d4c9c', fontSize: 14, margin: '4px 0 8px' }}>热门贴吧推荐</div>
            <div className="w10-tb-hot">
              {HOT_BARS.map((b) => (
                <div key={b.name} onClick={() => handleEnterBar(b.name)}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#0000cc' }}>{b.name}吧</div>
                  <div style={{ color: '#666', marginTop: 3, lineHeight: '18px' }}>{b.desc}</div>
                  <div style={{ color: '#888', marginTop: 3 }}>
                    会员 <b style={{ color: '#cc0000' }}>{b.members}</b> · 贴子 <b style={{ color: '#cc0000' }}>{b.posts}</b>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ fontWeight: 700, color: '#1d4c9c', fontSize: 14, margin: '14px 0 6px' }}>今日贴吧热帖</div>
            <table className="w10-tb-table" style={{ borderTop: '1px solid #d5e2f2' }}>
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>回复</th>
                  <th style={{ width: 92 }}>贴吧</th>
                  <th>标题</th>
                  <th style={{ width: 110 }}>作者</th>
                  <th style={{ width: 64 }}>时间</th>
                </tr>
              </thead>
              <tbody>{threads.map((t) => threadRow(t, true))}</tbody>
            </table>
          </div>
        )}

        {/* 吧内帖子列表 */}
        {currentBar && !currentThread && (
          <div>
            <div className="w10-tb-banner">
              <div className="w10-tb-bar-ava">{currentBarMeta.name.slice(0, 2)}</div>
              <div style={{ flex: 1 }}>
                <span className="w10-tb-bar-name">{currentBarMeta.name}吧</span>
                <button
                  type="button"
                  className={`w10-tb-follow ${followed[currentBar] ? 'on' : ''}`}
                  onClick={() => setFollowed((p) => ({ ...p, [currentBar]: !p[currentBar] }))}
                >
                  {followed[currentBar] ? '已关注' : '+ 关注'}
                </button>
                <div className="w10-tb-stat">
                  会员：<b>{currentBarMeta.members}</b>
                  &nbsp;&nbsp;贴子：<b>{currentBarMeta.posts}</b>
                  &nbsp;&nbsp;吧主：<span style={{ color: '#0000cc' }}>{currentBarMeta.owner}</span>
                </div>
                <div className="w10-tb-desc">{currentBarMeta.desc}</div>
              </div>
            </div>

            <div className="w10-tb-nav">
              <button type="button" className={`w10-tb-navtab ${barTab === 'all' ? 'active' : ''}`} onClick={() => setBarTab('all')}>
                看贴
              </button>
              <button type="button" className={`w10-tb-navtab ${barTab === 'good' ? 'active' : ''}`} onClick={() => setBarTab('good')}>
                精品
              </button>
              <button type="button" className="w10-tb-navtab">图片</button>
              <button type="button" className="w10-tb-navtab">视频</button>
              <button type="button" className="w10-tb-navtab">吧主</button>
              <div className="sp" />
              <span className="inbar">吧内搜索</span>
            </div>

            <div className="w10-tb-main">
              <div className="w10-tb-left">
                <table className="w10-tb-table">
                  <thead>
                    <tr>
                      <th style={{ width: 52, textAlign: 'center' }}>回复</th>
                      <th>标题</th>
                      <th style={{ width: 104 }}>作者</th>
                      <th style={{ width: 104 }}>最后回复</th>
                      <th style={{ width: 60 }}>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {barThreads.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', color: '#888', padding: 28 }}>
                          本吧暂无贴子，欢迎在下方抢沙发发表第一帖！
                        </td>
                      </tr>
                    ) : (
                      barThreads.map((t) => threadRow(t, false))
                    )}
                  </tbody>
                </table>
                {pager}

                <form onSubmit={handleCreateThread} className="w10-tb-form">
                  <h4>发表新贴</h4>
                  <input
                    type="text"
                    className="w10-tb-input"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="请填写标题..."
                  />
                  <textarea
                    className="w10-tb-textarea"
                    value={newBody}
                    onChange={(e) => setNewBody(e.target.value)}
                    placeholder="请输入正文内容..."
                    rows={5}
                  />
                  <div style={{ color: '#888', marginBottom: 8 }}>表情　图片　视频　附件</div>
                  <button type="submit" className="w10-tb-btn w10-tb-btn-main">发 表</button>
                </form>
              </div>
              {sidebar}
            </div>
          </div>
        )}

        {/* 帖子详情 */}
        {currentThread && (
          <div>
            <div style={{ marginTop: 4, color: '#666' }}>
              <button type="button" className="w10-tb-link" onClick={() => { setCurrentBar(null); setCurrentThreadId(null); }}>
                百度贴吧
              </button>
              {' > '}
              <button type="button" className="w10-tb-link" onClick={() => setCurrentThreadId(null)}>
                {currentThread.bar}吧
              </button>
              {' > 浏览帖子'}
            </div>
            <div className="w10-tb-thread-hd">
              <span className="w10-tb-thread-title">{currentThread.title}</span>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button type="button" className="w10-tb-btn" onClick={() => setOnlyOp((v) => !v)}>
                  {onlyOp ? '查看全部' : '只看楼主'}
                </button>
                <button type="button" className="w10-tb-btn">收藏</button>
                <button type="button" className="w10-tb-btn w10-tb-btn-main">回复</button>
              </div>
            </div>

            {currentThread.floors
              .filter((f) => !onlyOp || f.author === currentThread.author)
              .map((f) => (
                <div key={f.floor} className="w10-tb-post">
                  <div className="w10-tb-author">
                    <div
                      className="w10-tb-ava"
                      style={{ background: `linear-gradient(160deg,hsl(${hueOf(f.author)},55%,62%),hsl(${hueOf(f.author)},60%,42%))` }}
                    >
                      {f.author.slice(0, 1)}
                    </div>
                    <div className="w10-tb-aname" style={{ color: '#0000cc' }}>{f.author}</div>
                    <div>
                      <span className={`w10-tb-lv ${lvOf(f.level) >= 7 ? 'hi' : ''}`}>{f.level}</span>
                      {f.author === currentThread.author && <span className="w10-tb-op">楼主</span>}
                    </div>
                    <div style={{ fontSize: 11, color: '#999', marginTop: 6 }}>IP: {f.ip}</div>
                  </div>
                  <div className="w10-tb-body">
                    <div className="w10-tb-text">{f.text}</div>
                    <div>
                      <div className="w10-tb-foot">
                        <span>{f.floor}楼</span>
                        <span>{f.time}</span>
                        <span style={{ color: '#0000cc' }}>回复</span>
                      </div>
                      {(f.lzl.length > 0 || f.floor === 1) && (
                        <div className="w10-tb-lzl">
                          {f.lzl.map((s) => (
                            <div key={s.id} className="w10-tb-lzl-item">
                              <b style={{ color: '#0000cc' }}>{s.author}：</b>
                              <span>{s.text}</span>
                              <span style={{ color: '#999', marginLeft: 8 }}>{s.time}</span>
                              <span style={{ color: '#0000cc', marginLeft: 8 }}>回复</span>
                            </div>
                          ))}
                          <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
                            <input
                              type="text"
                              value={lzlDraft[f.floor] || ''}
                              onChange={(e) => setLzlDraft((p) => ({ ...p, [f.floor]: e.target.value }))}
                              placeholder="我也说一句..."
                              style={{ flex: 1, height: 23, border: '1px solid #c3d4e8', padding: '0 5px', fontSize: 12, boxSizing: 'border-box' }}
                            />
                            <button type="button" className="w10-tb-btn" style={{ height: 23, fontSize: 12 }} onClick={() => handleAddLzl(f.floor)}>
                              发表
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

            {pager}

            <form onSubmit={handleAddFloor} className="w10-tb-form">
              <h4>发表回复</h4>
              <textarea
                className="w10-tb-textarea"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={5}
                placeholder="输入你的回复内容..."
              />
              <div style={{ color: '#888', marginBottom: 8 }}>表情　图片　视频</div>
              <button type="submit" className="w10-tb-btn w10-tb-btn-main">发 表</button>
            </form>
          </div>
        )}

        <div className="w10-tb-foot-note">
          <div>
            <span style={{ color: '#0000cc' }}>贴吧首页</span>　|　<span style={{ color: '#0000cc' }}>意见反馈</span>　|　
            <span style={{ color: '#0000cc' }}>贴吧协议</span>　|　<span style={{ color: '#0000cc' }}>隐私政策</span>　|　
            <span style={{ color: '#0000cc' }}>吧主制度</span>
          </div>
          <div>©2011 Baidu　使用百度前必读</div>
        </div>
      </div>
    </div>
  );
};

/* 剧本 ie.page 自定义贴吧帖子详情（theme=forum + 百度贴吧）：
   与 TiebaSite 详情页同一套 2011 版式，保留 ie.block 锚点供镜头/滚动定位 */
export interface TiebaPageBlock {
  id?: string;
  kind?: string;
  title?: string;
  author?: string;
  time?: string;
  text?: string;
  imageUrl?: string;
  linkLabel?: string;
  linkPageId?: string;
}

export interface TiebaPageData {
  title: string;
  address?: string;
  siteName?: string;
  subtitle?: string;
  blocks: TiebaPageBlock[];
}

export const TiebaThreadPage: React.FC<{
  page: TiebaPageData;
  onNavigateLink?: (pageId: string) => void;
}> = ({ page, onNavigateLink }) => {
  const heading = page.blocks.find((b) => b.kind === 'heading');
  const floors = page.blocks.filter((b) => b.kind === 'post' || b.kind === 'comment');
  const others = page.blocks.filter((b) => b.kind !== 'heading' && b.kind !== 'post' && b.kind !== 'comment');
  const barName =
    (page.subtitle || '').split('·')[0].trim() ||
    (page.title.match(/_(.+?吧)_百度贴吧/) || [])[1] ||
    '百度贴吧';
  const threadTitle = heading?.title || heading?.text || page.title.replace(/_.+?_百度贴吧$/, '');
  const anchor = (b?: TiebaPageBlock) =>
    b?.id ? { 'data-director-id': 'ie.block', 'data-director-subid': `ie.block:${b.id}` } : {};
  const levelOf = (author: string) =>
    author === '匿名' ? '匿名用户' : `吧友 Lv.${3 + (hueOf(author) % 6)}`;

  const pager = (
    <div className="w10-tb-page">
      <span>首页</span>
      <span>上一页</span>
      <span className="cur">1</span>
      <button type="button">2</button>
      <button type="button">3</button>
      <span>…</span>
      <button type="button">下一页</button>
      <button type="button">尾页</button>
    </div>
  );

  return (
    <div className="w10-tb">
      <style>{TB_CSS}</style>
      <div className="w10-tb-top">
        <div>
          <span className="w10-tb-link">百度首页</span>
          <span className="sep">|</span>
          <span className="w10-tb-link">hao123</span>
          <span className="sep">|</span>
          <span>贴吧</span>
          <span className="sep">|</span>
          <span>知道</span>
          <span className="sep">|</span>
          <span>百科</span>
        </div>
        <div>
          <span style={{ color: '#333' }}>Administrator</span>
          <span className="sep">|</span>
          <span>我的i贴吧</span>
          <span className="sep">|</span>
          <span>消息(0)</span>
          <span className="sep">|</span>
          <span>设置</span>
          <span className="sep">|</span>
          <span>退出</span>
        </div>
      </div>

      <div className="w10-tb-wrap">
        <div className="w10-tb-hd">
          <div className="w10-tb-logo">
            <img src="/web2010/baidu_logo_sm.gif" alt="百度" height={40} />
            <span className="w10-tb-logo-txt">贴吧</span>
          </div>
          <div>
            <div className="w10-tb-search-tabs">
              {['新闻', '网页', '贴吧', '知道', 'MP3', '图片', '视频', '地图'].map((tab) =>
                tab === '贴吧' ? <b key={tab}>{tab}</b> : <span key={tab} className="w10-tb-link">{tab}</span>,
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="text" className="w10-tb-kw" value={barName.replace(/吧$/, '')} readOnly />
              <button type="button" className="w10-tb-btn w10-tb-btn-main">进入贴吧</button>
              <button type="button" className="w10-tb-btn">贴吧搜索</button>
              <span style={{ color: '#0000cc' }}>高级搜索</span>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 4, color: '#666' }}>
          <span className="w10-tb-link">百度贴吧</span>
          {' > '}
          <span className="w10-tb-link">{barName}</span>
          {' > 浏览帖子'}
          {page.subtitle && page.subtitle.includes('·') && (
            <span style={{ marginLeft: 12, color: '#888' }}>{page.subtitle.split('·').slice(1).join('·').trim()}</span>
          )}
        </div>

        <div className="w10-tb-thread-hd" {...anchor(heading)}>
          <span className="w10-tb-thread-title">{threadTitle}</span>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="w10-tb-btn">只看楼主</button>
            <button type="button" className="w10-tb-btn">收藏</button>
            <button type="button" className="w10-tb-btn w10-tb-btn-main">回复</button>
          </div>
        </div>

        {floors.map((f, i) => {
          const author = f.author || '匿名';
          const isOp = i === 0;
          const lv = levelOf(author);
          return (
            <div key={f.id || i} className="w10-tb-post" {...anchor(f)}>
              <div className="w10-tb-author">
                <div
                  className="w10-tb-ava"
                  style={{ background: `linear-gradient(160deg,hsl(${hueOf(author)},55%,62%),hsl(${hueOf(author)},60%,42%))` }}
                >
                  {author.slice(0, 1)}
                </div>
                <div className="w10-tb-aname" style={{ color: '#0000cc' }}>{author}</div>
                <div>
                  <span className={`w10-tb-lv ${lvOf(lv) >= 7 ? 'hi' : ''}`}>{lv}</span>
                  {isOp && <span className="w10-tb-op">楼主</span>}
                </div>
              </div>
              <div className="w10-tb-body">
                <div>
                  {f.title && f.author && (
                    <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{f.title}</div>
                  )}
                  {f.text && <div className="w10-tb-text">{f.text}</div>}
                  {f.imageUrl && (
                    <img src={f.imageUrl} alt="" style={{ maxWidth: '100%', maxHeight: 360, marginTop: 8, display: 'block' }} />
                  )}
                  {f.linkLabel && f.linkPageId && (
                    <button
                      type="button"
                      className="w10-tb-link"
                      style={{ marginTop: 8, padding: 0, border: 'none', background: 'transparent', fontSize: 12 }}
                      onClick={() => onNavigateLink?.(f.linkPageId!)}
                    >
                      {f.linkLabel}
                    </button>
                  )}
                </div>
                <div className="w10-tb-foot">
                  {/^\d+楼$/.test(author) ? <span>{author}</span> : isOp ? <span>楼主</span> : null}
                  {f.time && <span>{f.time}</span>}
                  <span style={{ color: '#0000cc' }}>回复</span>
                </div>
              </div>
            </div>
          );
        })}

        {others.map((b, i) => (
          <div key={b.id || `o${i}`} className="w10-tb-post" {...anchor(b)}>
            <div className="w10-tb-body" style={{ minHeight: 0 }}>
              {b.title && <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{b.title}</div>}
              {b.text && <div className="w10-tb-text">{b.text}</div>}
              {b.imageUrl && (
                <img src={b.imageUrl} alt="" style={{ maxWidth: '100%', maxHeight: 360, marginTop: 8, display: 'block' }} />
              )}
              {b.linkLabel && b.linkPageId && (
                <button
                  type="button"
                  className="w10-tb-link"
                  style={{ marginTop: 8, padding: 0, border: 'none', background: 'transparent', fontSize: 12 }}
                  onClick={() => onNavigateLink?.(b.linkPageId!)}
                >
                  {b.linkLabel}
                </button>
              )}
            </div>
          </div>
        ))}

        {pager}

        <div className="w10-tb-form">
          <h4>发表回复</h4>
          <textarea className="w10-tb-textarea" rows={5} placeholder="输入你的回复内容..." />
          <div style={{ color: '#888', marginBottom: 8 }}>表情　图片　视频</div>
          <button type="button" className="w10-tb-btn w10-tb-btn-main">发 表</button>
        </div>

        <div className="w10-tb-foot-note">
          <div>
            <span style={{ color: '#0000cc' }}>贴吧首页</span>　|　<span style={{ color: '#0000cc' }}>意见反馈</span>　|　
            <span style={{ color: '#0000cc' }}>贴吧协议</span>　|　<span style={{ color: '#0000cc' }}>隐私政策</span>　|　
            <span style={{ color: '#0000cc' }}>吧主制度</span>
          </div>
          <div>©2011 Baidu　使用百度前必读</div>
        </div>
      </div>
    </div>
  );
};
