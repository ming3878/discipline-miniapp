// 首页：记录卡列表（FR-01）
const DB = require('../../utils/db.js');
const S = require('../../utils/stats.js');
const D = require('../../utils/date.js');

// 暂停时长（分钟）：文案和计时都以它为准，改一处即可
const PAUSE_MIN = 10;

Page({
  data: {
    loading: true,
    today: '',
    dateLabel: '',
    greet: '',
    total: 0,
    cards: [],
    // 暂停一下：纯本地倒计时，不写库、不进任何统计
    pauseOpen: false,
    pauseStage: 'idle',        // idle（未开始） / running（倒计时中） / done（结束）
    pauseMinutes: PAUSE_MIN,
    pauseTotal: PAUSE_MIN * 60,
    pauseLeft: PAUSE_MIN * 60,
    pauseClock: '10:00',
    pauseEndAt: 0,
    // 三态文案由 pauseCopy() 统一生成，WXML 只负责渲染
    pauseDesc: '',
    pauseLabel: '',
    pausePrimary: '',
    pauseSecondary: '',
    pauseNote: ''
  },

  onLoad() {
    const today = D.todayKey();
    this.setData({
      today,
      dateLabel: this.fmtDateLabel(today),
      greet: this.fmtGreet()
    });
  },

  // 文案对齐原型：11月24日 · 周二
  fmtDateLabel(key) {
    return `${Number(key.slice(5, 7))}月${Number(key.slice(8))}日 · 周${D.weekdayLabel(key)}`;
  },

  // 文案对齐原型：下午好，稳住。
  fmtGreet() {
    const h = new Date().getHours();
    let word = '夜深了';
    if (h >= 5 && h < 9) word = '早上好';
    else if (h >= 9 && h < 12) word = '上午好';
    else if (h >= 12 && h < 14) word = '中午好';
    else if (h >= 14 && h < 18) word = '下午好';
    else if (h >= 18 && h < 23) word = '晚上好';
    return `${word}，稳住。`;
  },

  onShow() {
    // 跨零点从后台切回时重新取当天日期并刷新
    this.loadData();
    // 后台/锁屏回来按结束时间戳重算，不依赖 setInterval 是否在后台跑过
    if (this.data.pauseOpen && this.data.pauseStage === 'running') {
      this.syncPause();
      // onHide 已经把定时器清掉了，回到前台得重新挂上，否则数字停住不再走动
      if (this.data.pauseStage === 'running' && !this._pauseTimer) {
        this._pauseTimer = setInterval(() => this.syncPause(), 1000);
      }
    }
  },

  onHide() {
    this.stopPauseTimer();
  },

  onUnload() {
    this.stopPauseTimer();
  },

  onPullDownRefresh() {
    // 下拉是用户主动要最新数据，先让缓存失效，否则 15s 内会命中缓存看起来没刷新
    DB.invalidateCheckins();
    this.loadData().then(() => wx.stopPullDownRefresh());
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const today = D.todayKey();
      const [habits, rows] = await DB.getDashboard();
      const grouped = new Map(habits.map(h => [h._id, []]));
      for (const row of rows) grouped.get(row.habitId).push(row);
      const cards = habits.map((h) => {
        const records = grouped.get(h._id);
        const detail = S.habitDetail(h, records, today);
        const streak = S.streakParts(h, records, today);
        return {
          id: h._id,
          icon: h.icon,
          name: h.name,
          subtitle: h.subtitle,
          weekCells: S.weekCells(h, records, today),
          overLimit: detail.overLimit,
          cleanDays: detail.cleanDays,
          streakMain: streak.main,
          streakCompare: streak.compare,
          periodCount: detail.periodCount,
          limit: Number(h.limit),
          periodName: S.periodText(h.periodType)
        };
      });
      this.setData({
        loading: false,
        cards,
        total: cards.length,
        today,
        dateLabel: this.fmtDateLabel(today)
      });
    } catch (err) {
      console.error('[首页] 加载失败', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  },

  // ---------- 暂停一下：冲动缓冲，不写库、不影响任何统计 ----------
  fmtClock(totalSec) {
    const s = Math.max(0, Math.ceil(totalSec));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    return `${mm < 10 ? '0' : ''}${mm}:${ss < 10 ? '0' : ''}${ss}`;
  },

  // 三态文案：准备 / 进行中 / 结束。全程不评价，不用成功失败这类考核词
  pauseCopy(stage) {
    if (stage === 'running') {
      return {
        pauseDesc: '先把注意力放回当下，不必马上做决定。',
        pauseLabel: '正在暂停',
        pausePrimary: '暂停中…',
        pauseSecondary: '结束暂停',
        pauseNote: '这不是打卡，只是给自己一点缓冲。'
      };
    }
    if (stage === 'done') {
      return {
        pauseDesc: `这 ${PAUSE_MIN} 分钟，已经留给自己了。`,
        pauseLabel: '缓冲时间结束',
        pausePrimary: `再暂停 ${PAUSE_MIN} 分钟`,
        pauseSecondary: '回到首页',
        pauseNote: '不需要给这段时间打分，接下来由你决定。'
      };
    }
    return {
      pauseDesc: '不用急着做决定，给自己一点时间。',
      pauseLabel: `给自己 ${PAUSE_MIN} 分钟`,
      pausePrimary: '开始暂停',
      pauseSecondary: '暂时不用',
      pauseNote: '这不是打卡，只是给自己一点缓冲。'
    };
  },

  // 打开只到「准备」状态：先看清是 10 分钟，按「开始暂停」才真正计时
  openPause() {
    this.stopPauseTimer();
    const total = PAUSE_MIN * 60;
    this.setData(Object.assign({
      pauseOpen: true,
      pauseStage: 'idle',
      pauseMinutes: PAUSE_MIN,
      pauseTotal: total,
      pauseLeft: total,
      pauseClock: this.fmtClock(total),
      pauseEndAt: 0
    }, this.pauseCopy('idle')));
  },

  startPauseTap() {
    // 已经在计时就忽略重复点击；结束后再点是「再暂停一轮」
    if (this.data.pauseStage === 'running') return;
    this.startPause(PAUSE_MIN);
  },

  startPause(minutes) {
    this.stopPauseTimer();
    const total = (minutes || PAUSE_MIN) * 60;
    this.setData(Object.assign({
      pauseStage: 'running',
      pauseMinutes: minutes || PAUSE_MIN,
      pauseTotal: total,
      pauseLeft: total,
      pauseClock: this.fmtClock(total),
      pauseEndAt: Date.now() + total * 1000
    }, this.pauseCopy('running')));
    this._pauseTimer = setInterval(() => this.syncPause(), 1000);
  },

  // 按结束时间戳算剩余，天然兼容后台挂起 / 锁屏
  syncPause() {
    const left = Math.max(0, Math.ceil((this.data.pauseEndAt - Date.now()) / 1000));
    if (left <= 0) {
      this.stopPauseTimer();
      this.setData(Object.assign({ pauseStage: 'done', pauseLeft: 0, pauseClock: '00:00' }, this.pauseCopy('done')));
    } else {
      this.setData({ pauseLeft: left, pauseClock: this.fmtClock(left) });
    }
  },

  stopPauseTimer() {
    if (this._pauseTimer) {
      clearInterval(this._pauseTimer);
      this._pauseTimer = null;
    }
  },

  // 关掉弹层：清定时器，不留任何记录
  closePause() {
    this.stopPauseTimer();
    this.setData({ pauseOpen: false });
  },

  // 点遮罩也能关，但进行中不关——只留「结束暂停」一个出口，避免误触把等待清掉
  tapPauseMask() {
    if (this.data.pauseStage === 'running') return;
    this.closePause();
  },

  noop() {},

  goRecord(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/record/record?habitId=${id}` });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/habit-stats/habit-stats?id=${id}` });
  },

  goHabits() {
    wx.switchTab({ url: '/pages/habits/habits' });
  }
});
