// 破戒记录页（FR-02）
const DB = require('../../utils/db.js');
const D = require('../../utils/date.js');
const S = require('../../utils/stats.js');

const MAX_COUNT = DB.MAX_COUNT; // 99，与写入层同一口径

Page({
  data: {
    habitId: '',
    habit: null,
    date: '',
    minDate: '',   // C4 起点：日期不得早于此
    maxDate: '',   // 今天：不得晚于此
    dateText: '',
    minLabel: '',
    periodLabel: '',
    count: 1,
    canMinus: false,
    canPlus: true,
    note: '',
    saving: false,
    result: null   // 结果卡：保存成功后展示本次记录带来的真实数据变化
  },

  async onLoad(options) {
    const habitId = options.habitId || '';
    const today = D.todayKey();
    this.setData({ habitId, date: today, maxDate: today, dateText: this.fmtDate(today) });
    if (!habitId) {
      wx.showToast({ title: '戒断目标不存在', icon: 'none' });
      return;
    }
    try {
      const habit = await DB.getHabitById(habitId);
      if (!habit) {
        wx.showToast({ title: '戒断目标不存在', icon: 'none' });
        return;
      }
      const periodMap = { day: '每天', week: '每周', month: '每月' };
      this.setData({
        habit,
        minDate: habit.startDate,
        minLabel: habit.startDate.slice(5),
        periodLabel: periodMap[habit.periodType] || '每周',
        dateText: this.fmtDate(this.data.date)
      });
      wx.setNavigationBarTitle({ title: '记录一次' });
    } catch (err) {
      console.error('[记录页] 加载戒断目标失败', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // 文案对齐原型：2026-11-24 · 今天
  fmtDate(key) {
    const today = this.data.maxDate || D.todayKey();
    let rel;
    if (key === today) rel = '今天';
    else if (key === D.shiftDay(today, -1)) rel = '昨天';
    else rel = `周${D.weekdayLabel(key)}`;
    return `${key} · ${rel}`;
  },

  onShow() {
    this.syncDate();
  },

  syncDate() {
    const today = D.todayKey();
    if (this.data.maxDate === today || this.data.result || this.data.saving) return;
    const date = this.manualDate || this.pendingRequest ? this.data.date : today;
    this.setData({ maxDate: today, date });
    this.setData({ dateText: this.fmtDate(date) });
  },

  onDateChange(e) {
    this.manualDate = true;
    const date = e.detail.value;
    this.setData({ date, dateText: this.fmtDate(date) });
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  // 次数计步器：收敛到 [1, MAX_COUNT]，边界置灰
  setCount(n) {
    const v = Math.min(MAX_COUNT, Math.max(1, Math.floor(Number(n)) || 1));
    this.setData({ count: v, canMinus: v > 1, canPlus: v < MAX_COUNT });
  },

  minusCount() {
    if (this.data.count <= 1) return;
    this.setCount(this.data.count - 1);
  },

  plusCount() {
    if (this.data.count >= MAX_COUNT) return;
    this.setCount(this.data.count + 1);
  },

  async save() {
    if (this.data.saving || this.data.result || this.committed || !this.data.habit) return;
    this.syncDate();
    const { habitId, date, minDate, maxDate, note } = this.data;
    const count = Number(this.data.count);
    // 校验：次数为 [1, MAX_COUNT] 的整数
    if (!Number.isInteger(count) || count < 1) {
      wx.showToast({ title: '次数至少为 1', icon: 'none' });
      return;
    }
    if (count > MAX_COUNT) {
      wx.showToast({ title: `次数不能超过 ${MAX_COUNT}`, icon: 'none' });
      return;
    }
    // 校验：日期在 [C4, 今天] 之间
    if (date < minDate || date > maxDate) {
      wx.showToast({ title: '日期需在开始日期与今天之间', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    try {
      const habit = this.data.habit;
      const today = this.data.maxDate;
      const input = { habitId, date, count, note: note.trim() };
      const key = JSON.stringify(input);
      if (!this.pendingRequest || this.pendingRequest.key !== key) {
        this.pendingRequest = { key, id: Date.now().toString(36) + Math.random().toString(36).slice(2) };
      }
      const requestId = this.pendingRequest.id;
      const rows = await DB.getCheckinsByHabit(habitId);
      const beforeRecords = rows.filter(row => row._id !== requestId);
      // 按「记录日期」算这次破戒前的连续天数：补记历史时不会错说成今天归零
      const beforeDays = S.cleanDaysBefore(habit, beforeRecords, date);
      const reset = date === today;

      await DB.addCheckin({ ...input, requestId });
      this.committed = true;
      const afterRecords = beforeRecords.concat(input);
      const afterClean = S.currentCleanDays(habit, afterRecords, today);
      const used = S.periodCount(habit, afterRecords, today);
      const limit = Number(habit.limit);
      const over = S.isOverLimit(habit, afterRecords, today);
      const longest = S.longestCleanDays(habit, afterRecords, today);

      this.setData({
        saving: false,
        result: {
          beforeDays,
          beforeLabel: reset ? '上一次连续坚持' : '破戒前连续坚持',
          action: reset ? '重新开始' : '继续坚持',
          savedText: reset ? '本次记录已保存' : `补记 ${date.slice(5)} · 当前已坚持 ${afterClean} 天`,
          longest,
          used,
          usedText: S.periodText(habit.periodType),
          limit,
          over
        }
      });
    } catch (err) {
      if (this.committed) {
        console.error('[记录页] 统计失败', err);
        wx.showToast({ title: '已保存，统计稍后刷新', icon: 'none' });
        wx.navigateBack();
        return;
      }
      console.error('[记录页] 保存失败', err);
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      this.setData({ saving: false });
    }
  },

  closeResult() {
    wx.navigateBack();
  }
});
