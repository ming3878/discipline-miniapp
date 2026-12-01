// 首页：记录卡列表（FR-01）
const DB = require('../../utils/db.js');
const S = require('../../utils/stats.js');
const D = require('../../utils/date.js');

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
    pauseStage: 'idle',        // idle（未开始） / countdown / ask
    pauseHabitId: '',
    pauseMinutes: 10,
    pauseTotal: 600,
    pauseLeft: 600,
    pauseClock: '10:00',
    pauseHint: '',
    pauseEndAt: 0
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
    if (this.data.pauseOpen && this.data.pauseStage === 'countdown') {
      this.syncPause();
      // onHide 已经把定时器清掉了，回到前台得重新挂上，否则数字停住不再走动
      if (this.data.pauseStage === 'countdown' && !this._pauseTimer) {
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
      const [habits, records] = await Promise.all([DB.getHabits(), DB.getAllCheckins()]);
      const cards = habits.map((h) => {
        const detail = S.habitDetail(h, records, today);
        const streak = S.streakParts(h, records, today);
        const periodNames = { day: '今日', week: '本周', month: '本月' };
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
          periodName: periodNames[h.periodType] || '本周期'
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

  // 打开只到「准备」状态：先看清是 10 分钟，按「开始暂停」才真正计时
  openPause() {
    const cards = this.data.cards || [];
    // 默认选中第一个目标；单目标时不再显示选择项
    const defaultId = cards.length ? cards[0].id : '';
    this.stopPauseTimer();
    this.setData({
      pauseOpen: true,
      pauseStage: 'idle',
      pauseHabitId: this.data.pauseHabitId || defaultId,
      pauseMinutes: 10,
      pauseTotal: 600,
      pauseLeft: 600,
      pauseClock: this.fmtClock(600),
      pauseHint: '',
      pauseEndAt: 0
    });
  },

  startPauseTap() {
    this.startPause(this.data.pauseMinutes || 10);
  },

  // 选目标只切换高亮，不重置倒计时（避免误触把已等待的时间清零）
  pickPauseHabit(e) {
    this.setData({ pauseHabitId: e.currentTarget.dataset.id });
  },

  startPause(minutes) {
    this.stopPauseTimer();
    const total = minutes * 60;
    const endAt = Date.now() + total * 1000;
    this.setData({
      pauseStage: 'countdown',
      pauseMinutes: minutes,
      pauseTotal: total,
      pauseLeft: total,
      pauseClock: this.fmtClock(total),
      pauseHint: this.fmtLeftHint(total),
      pauseEndAt: endAt
    });
    this._pauseTimer = setInterval(() => this.syncPause(), 1000);
  },

  // 「还剩 8 分 12 秒」：不画进度条，用一句话给出进度感
  fmtLeftHint(leftSec) {
    const s = Math.max(0, Math.ceil(leftSec));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    if (mm <= 0) return `还剩 ${ss} 秒`;
    return `还剩 ${mm} 分 ${ss} 秒`;
  },

  // 按结束时间戳算剩余，天然兼容后台挂起 / 锁屏
  syncPause() {
    const left = Math.max(0, Math.ceil((this.data.pauseEndAt - Date.now()) / 1000));
    if (left <= 0) {
      this.stopPauseTimer();
      this.setData({ pauseStage: 'ask', pauseLeft: 0, pauseClock: '00:00', pauseHint: '' });
    } else {
      this.setData({ pauseLeft: left, pauseClock: this.fmtClock(left), pauseHint: this.fmtLeftHint(left) });
    }
  },

  stopPauseTimer() {
    if (this._pauseTimer) {
      clearInterval(this._pauseTimer);
      this._pauseTimer = null;
    }
  },

  // 提前退出：只关弹层，不留任何记录
  closePause() {
    this.stopPauseTimer();
    this.setData({ pauseOpen: false });
  },

  // 倒计时结束后的两个反馈都不评价、不写库，只是关掉
  pauseFeedback() {
    this.stopPauseTimer();
    this.setData({ pauseOpen: false });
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
