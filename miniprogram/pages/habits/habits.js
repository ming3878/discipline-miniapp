// 戒断目标管理页（FR-03 新增/编辑、FR-07 删除、排序）
const DB = require('../../utils/db.js');
const D = require('../../utils/date.js');

const EMOJIS = ['🚭', '🎮', '🌙', '🍺', '🍬', '📱', '🍖', '☕', '✈️', '🎲', '🛒', '💸', '🛌', '🍟', '🎬', '✍️'];
const PERIODS = [
  { key: 'day', label: '每天' },
  { key: 'week', label: '每周' },
  { key: 'month', label: '每月' }
];
const PERIOD_UNIT = { day: '天', week: '周', month: '月' };
const PERIOD_TEXT = { day: '每天', week: '每周', month: '每月' };

Page({
  data: {
    loading: true,
    habits: [],
    // 编辑表单
    showForm: false,
    isEdit: false,
    editId: '',
    form: { name: '', subtitle: '', icon: '🚭', startDate: '', periodType: 'week', limit: 1 },
    emojis: EMOJIS,
    periods: PERIODS,
    periodUnit: PERIOD_UNIT,
    today: '',
    editMinDate: '',   // 编辑 C4 时：不得晚于最早破戒记录
    editMaxDate: ''    // 不得晚于今天
  },

  onShow() {
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const today = D.todayKey();
      // 列表只需要 habits 本身；最早破戒日期改为编辑时按需查，不再预先拉全表
      const all = await DB.getHabits(true);
      const pending = all.filter(h => h.deleting);
      const habitsRaw = all.filter(h => !h.deleting);
      // WXML 不支持 .slice()，列表展示用的短日期与周期文案在此预处理
      const habits = habitsRaw.map((h) => Object.assign({}, h, {
        startShort: h.startDate ? h.startDate.slice(5) : '',
        periodText: PERIOD_TEXT[h.periodType] || '每周'
      }));
      this.setData({ loading: false, habits, pending, today });
    } catch (err) {
      console.error('[戒断目标管理] 加载失败', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // ---------- 新增 ----------
  addHabit() {
    const today = D.todayKey();
    this.setData({
      showForm: true,
      isEdit: false,
      editId: '',
      form: { name: '', subtitle: '', icon: '🚭', startDate: today, periodType: 'week', limit: 1 },
      editMinDate: '',
      editMaxDate: today
    });
  },

  // ---------- 编辑 ----------
  async editHabit(e) {
    const id = e.currentTarget.dataset.id;
    const h = this.data.habits.find((x) => x._id === id);
    if (!h) return;
    // 最早破戒日期按需查（只取 1 条），用于限制起点不得晚于首次破戒
    // 查不到就不能编辑：否则 editMaxDate 退化成今天，会把起点放到破戒之后
    let earliest = '';
    wx.showLoading({ title: '加载中', mask: true });
    try {
      earliest = await DB.getEarliestCheckinDate(id);
    } catch (err) {
      console.error('[戒断目标管理] 读取最早破戒日期失败', err);
      wx.hideLoading();
      wx.showToast({ title: '读取记录失败，请重试', icon: 'none' });
      return;
    }
    wx.hideLoading();
    this.setData({
      showForm: true,
      isEdit: true,
      editId: id,
      form: {
        name: h.name,
        subtitle: h.subtitle || '',
        icon: h.icon || '🚭',
        startDate: h.startDate,
        periodType: h.periodType,
        limit: Number(h.limit)
      },
      editMinDate: '',
      editMaxDate: earliest || this.data.today
    });
  },

  closeForm() {
    this.setData({ showForm: false });
  },

  // 阻止表单点击冒泡
  noop() {},

  // ---------- 表单输入 ----------
  onNameInput(e) { this.setData({ 'form.name': e.detail.value }); },
  onSubInput(e) { this.setData({ 'form.subtitle': e.detail.value }); },

  pickEmoji(e) {
    this.setData({ 'form.icon': e.currentTarget.dataset.icon });
  },

  onStartChange(e) {
    this.setData({ 'form.startDate': e.detail.value });
  },

  onPeriodChange(e) {
    this.setData({ 'form.periodType': PERIODS[e.detail.value].key });
  },

  // 上限次数计步器：范围 1~99
  minusLimit() {
    const cur = Number(this.data.form.limit) || 1;
    if (cur <= 1) return;
    this.setData({ 'form.limit': cur - 1 });
  },
  plusLimit() {
    const cur = Number(this.data.form.limit) || 1;
    if (cur >= 99) return;
    this.setData({ 'form.limit': cur + 1 });
  },

  // ---------- 保存 ----------
  async saveHabit() {
    const { form, isEdit, editId } = this.data;
    const name = (form.name || '').trim();
    const limit = Number(form.limit);
    // C1 标题非空
    if (!name) {
      wx.showToast({ title: '请输入标题', icon: 'none' });
      return;
    }
    // X >= 1 正整数
    if (!Number.isInteger(limit) || limit < 1) {
      wx.showToast({ title: '上限至少为 1', icon: 'none' });
      return;
    }
    // C4 校验：不晚于今天，编辑时也不晚于最早破戒记录
    if (!form.startDate || form.startDate > this.data.today) {
      wx.showToast({ title: '开始日期不能晚于今天', icon: 'none' });
      return;
    }
    if (isEdit && this.data.editMaxDate && form.startDate > this.data.editMaxDate) {
      wx.showToast({ title: '开始日期不能晚于最早破戒记录', icon: 'none' });
      return;
    }

    const payload = {
      name,
      subtitle: (form.subtitle || '').trim(),
      icon: form.icon,
      startDate: form.startDate,
      periodType: form.periodType,
      limit
    };

    // C5 变更提示：编辑时改了周期类型或上限 → 全量重算提示
    if (isEdit) {
      const old = this.data.habits.find((x) => x._id === editId);
      const c5Changed = old && (old.periodType !== form.periodType || Number(old.limit) !== limit);
      if (c5Changed) {
        const confirmed = await this.confirm('修改目标后，历史统计将按新目标全部重算，确定继续？');
        if (!confirmed) return;
      }
    }

    try {
      if (isEdit) {
        await DB.updateHabit(editId, payload);
      } else {
        await DB.addHabit(payload);
      }
      this.setData({ showForm: false });
      wx.showToast({ title: isEdit ? '已更新' : '已创建', icon: 'success' });
      this.loadData();
    } catch (err) {
      console.error('[戒断目标管理] 保存失败', err);
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    }
  },

  // ---------- 删除 ----------
  deleteHabit(e) {
    const { id, name } = e.currentTarget.dataset;
    this.doDelete(id, name);
  },

  async doDelete(id, name) {
    const confirmed = await this.confirm(`确定删除「${name}」？该戒断目标的全部破戒记录也会一并删除，且不可恢复。`);
    if (!confirmed) return;
    try {
      wx.showLoading({ title: '删除中', mask: true });
      await DB.deleteHabit(id);
      wx.hideLoading();
      wx.showToast({ title: '已删除', icon: 'success' });
      this.loadData();
    } catch (err) {
      wx.hideLoading();
      this.loadData();
      console.error('[戒断目标管理] 删除失败', err);
      wx.showToast({ title: '删除失败，请重试', icon: 'none' });
    }
  },

  // ---------- 更多操作（上移 / 下移 / 删除） ----------
  moreActions(e) {
    const { index, id, name } = e.currentTarget.dataset;
    wx.showActionSheet({
      itemList: ['上移', '下移', '删除'],
      success: (res) => {
        if (res.tapIndex === 0) this.moveTo(Number(index), -1);
        else if (res.tapIndex === 1) this.moveTo(Number(index), 1);
        else this.doDelete(id, name);
      },
      fail: () => {}
    });
  },

  // ---------- 排序 ----------
  async moveTo(index, delta) {
    const list = this.data.habits;
    const target = index + delta;
    if (target < 0) {
      wx.showToast({ title: '已经是第一个', icon: 'none' });
      return;
    }
    if (target >= list.length) {
      wx.showToast({ title: '已经是最后一个', icon: 'none' });
      return;
    }
    const ids = list.map((h) => h._id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await this.applyOrder(ids);
  },

  async applyOrder(ids) {
    try {
      await DB.reorderHabits(ids);
      this.loadData();
    } catch (err) {
      console.error('[戒断目标管理] 排序失败', err);
      wx.showToast({ title: '排序失败', icon: 'none' });
    }
  },

  confirm(content) {
    return new Promise((resolve) => {
      wx.showModal({
        title: '请确认',
        content,
        confirmText: '确定',
        cancelText: '取消',
        confirmColor: '#C0533B',
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false)
      });
    });
  }
});
