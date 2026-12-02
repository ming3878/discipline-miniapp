// 新增功能回归：近 7 周期趋势图（统计口径） + 暂停一下（倒计时行为）
// 趋势部分直接调用真实 stats.js；倒计时部分模拟 Page 实例执行 index.js 的方法
global.wx = {
  cloud: { database: () => ({ collection: () => ({}) }) },
  showToast() {},
  setNavigationBarTitle() {},
  stopPullDownRefresh() {}
};

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../miniprogram/utils/stats.js');
const D = require('../miniprogram/utils/date.js');

let pass = 0;
let fail = 0;
function ok(name, fn) {
  try {
    fn();
    pass++;
    console.log('  PASS ' + name);
  } catch (e) {
    fail++;
    console.log('  FAIL ' + name + ' => ' + e.message);
  }
}

const T = '2026-11-24'; // 周二

console.log('=== 需求二：近 7 周期趋势 ===');

const weekHabit = { _id: 'h', startDate: '2026-11-01', periodType: 'week', limit: 2, createdAt: 1 };
const weekRecs = [
  { habitId: 'h', date: '2026-11-05', count: 1 },  // 11-02~11-08 周
  { habitId: 'h', date: '2026-11-05', count: 2 },  // 同日第二条，须累加而非算条数
  { habitId: 'h', date: '2026-11-24', count: 9 }   // 进行中的当前周，不得计入
];

ok('周：已结束周期在前，本期在最后并标 current', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.start),
    ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  assert.strictEqual(t.data.length, 5);
  assert.strictEqual(t.data[4].current, true);
  assert.strictEqual(t.data[4].label, '本周');
  assert.ok(t.data.slice(0, 4).every((d) => !d.current));
});

ok('周：同日多条按 count 累加（3 次而非 2 条）', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.strictEqual(t.data[1].count, 3);
});

ok('周：空周期按 0 展示且标记 zero', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.strictEqual(t.data[0].count, 0);
  assert.strictEqual(t.data[0].zero, true);
  assert.strictEqual(t.data[0].heightPct, 0);
  assert.strictEqual(t.data[2].zero, true);
});

ok('周：超限标记与峰值归一（峰值含本期 → 最高柱 100%）', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.strictEqual(t.data[1].over, true);      // 3 > 2
  assert.strictEqual(t.data[3].over, false);     // 0 <= 2
  assert.strictEqual(t.data[4].over, true);      // 本周 9 > 2
  assert.strictEqual(t.limit, 2);
  assert.strictEqual(t.max, 9);                  // 本期次数一起参与峰值归一
  assert.strictEqual(t.data[4].heightPct, 100);
  assert.strictEqual(t.data[1].heightPct, 33);
  assert.strictEqual(t.limitPct, undefined);     // 上限虚线已删，不再输出位置
});

ok('周：等于上限算达成（over=false）', () => {
  const recs = [{ habitId: 'h', date: '2026-11-05', count: 2 }];
  const t = S.recentPeriodTrend(weekHabit, recs, T, 7);
  assert.strictEqual(t.data[1].over, false);
  assert.strictEqual(t.data[1].count, 2);
});

const dayHabit = { _id: 'h', startDate: '2026-11-20', periodType: 'day', limit: 1, createdAt: 1 };
const dayRecs = [
  { habitId: 'h', date: '2026-11-20', count: 1 },
  { habitId: 'h', date: '2026-11-22', count: 2 },
  { habitId: 'h', date: '2026-11-24', count: 5 }   // 今天，进行中
];

ok('日：已结束自然日在前，今天在最后', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.start),
    ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24']);
  assert.deepStrictEqual(t.data.map((d) => d.count), [1, 0, 2, 0, 5]);
  assert.strictEqual(t.data[4].current, true);
});

ok('日：起点当天计入（首周期即使不完整也计）', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.strictEqual(t.data[0].start, '2026-11-20');
  assert.strictEqual(t.data[0].count, 1);
});

const monthHabit = { _id: 'h', startDate: '2026-06-15', periodType: 'month', limit: 3, createdAt: 1 };
const monthRecs = [
  { habitId: 'h', date: '2026-06-20', count: 1 },
  { habitId: 'h', date: '2026-08-03', count: 4 }
];

ok('月：已结束自然月在前，本月在最后', () => {
  const t = S.recentPeriodTrend(monthHabit, monthRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1月', '第2月', '第3月', '第4月', '第5月', '本月']);
  assert.deepStrictEqual(t.data.map((d) => d.count), [1, 0, 4, 0, 0, 0]);
  assert.strictEqual(t.data[5].current, true);
});

ok('改上限后按新 limit 重算（limit 3→5，超限取消）', () => {
  const changed = Object.assign({}, monthHabit, { limit: 5 });
  const t = S.recentPeriodTrend(changed, monthRecs, T, 7);
  assert.strictEqual(t.limit, 5);
  assert.strictEqual(t.data[2].over, false);
  assert.strictEqual(t.max, 4);   // 峰值仍是 4，柱高不因改上限而变形
});

ok('删除记录后图表同步更新（去掉 8 月那条 → 归零）', () => {
  const left = monthRecs.filter((r) => r.date !== '2026-08-03');
  const t = S.recentPeriodTrend(monthHabit, left, T, 7);
  assert.strictEqual(t.data[2].count, 0);
  assert.strictEqual(t.data[2].zero, true);
  assert.strictEqual(t.max, 1); // 峰值只剩 1，柱高重新归一
});

ok('无任何记录：全 0、不报错、不出现除零', () => {
  const t = S.recentPeriodTrend(monthHabit, [], T, 7);
  assert.strictEqual(t.data.length, 6);   // 5 个已结束月 + 本月
  assert.ok(t.data.every((d) => d.zero && d.count === 0));
  assert.strictEqual(t.max, 1);                       // 兜底为 1，避免除以 0
  assert.ok(t.data.every((d) => d.heightPct === 0));  // 全零 → 全是零基线
});

ok('起点就是今天：只有本期一根柱，不返回空', () => {
  const h = Object.assign({}, dayHabit, { startDate: T });
  const t = S.recentPeriodTrend(h, [], T, 7);
  assert.strictEqual(t.data.length, 1);
  assert.strictEqual(t.data[0].current, true);
  assert.strictEqual(t.data[0].label, '今天');
});

ok('最多 7 根：6 个已结束周期 + 本期', () => {
  const h = Object.assign({}, monthHabit, { startDate: '2025-01-10' });
  const t = S.recentPeriodTrend(h, [], T, 7);
  assert.strictEqual(t.data.length, 7);
  assert.strictEqual(t.data[0].label, '第1月');
  assert.strictEqual(t.data[5].label, '第6月');
  assert.strictEqual(t.data[6].label, '本月');
  assert.strictEqual(t.data[6].current, true);
});

ok('横轴是周期序号，不是具体日期：周用第N周 + 本周', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1周', '第2周', '第3周', '第4周', '本周']);
});

ok('横轴序号：日类型用第N天 + 今天', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1天', '第2天', '第3天', '第4天', '今天']);
});

ok('详情行时间范围：周显示起止两日', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.strictEqual(t.data[0].range, '10/26–11/1');
  assert.strictEqual(t.data[1].range, '11/2–11/8');
});

ok('详情行时间范围：日只显示一天，不出现重复区间', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.strictEqual(t.data[0].range, '11/20');
  assert.ok(t.data[0].range.indexOf('–') === -1);
});

ok('详情行时间范围：月显示月份', () => {
  const t = S.recentPeriodTrend(monthHabit, monthRecs, T, 7);
  assert.strictEqual(t.data[0].range, '6月');
});

ok('pickTrend 只切选中项，不重新拉数据', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/habit-stats/habit-stats.js'), 'utf8');
  const body = js.slice(js.indexOf('pickTrend('), js.indexOf('// 构建月历网格'));
  assert.ok(body.indexOf("'trend.pickIndex'") > -1 && body.indexOf("'trend.pick'") > -1);
  assert.ok(!/DB\.|getCheckins|getHabitById/.test(body), '切换不应触发数据库请求');
});

ok('默认选中最后一项（本期），进页面先看本周', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/habit-stats/habit-stats.js'), 'utf8');
  assert.ok(js.indexOf('trend.pickIndex = trend.data.length - 1') > -1);
  assert.ok(js.indexOf('trend.pick = trend.data.length ?') > -1);
});

ok('现有口径未被改动', () => {
  assert.strictEqual(S.achievedCount(weekHabit, weekRecs, T), 3);
  assert.strictEqual(S.periodCount(weekHabit, weekRecs, T), 9);
  assert.strictEqual(S.habitDetail(weekHabit, weekRecs, T).achieved, 3);
});

console.log('\n=== 需求一：暂停一下（倒计时行为） ===');

// 模拟 Page 实例：用 vm 执行 index.js，捕获 Page(config)
let pageConfig = null;
const indexPath = path.join(__dirname, '..', 'miniprogram/pages/index/index.js');
const src = fs.readFileSync(indexPath, 'utf8');
// require 必须按页面文件所在目录解析，否则 ../../utils/db.js 找不到
const pageRequire = require('module').createRequire(indexPath);
vm.runInNewContext(src, {
  require: pageRequire,
  module: { exports: {} },
  exports: {},
  Page: (cfg) => { pageConfig = cfg; },
  console,
  Date, // 注入同一个 Date，测试里 mock Date.now 才能影响倒计时计算
  setInterval: (fn) => { mockTimer.fn = fn; return 1; },
  clearInterval: () => { mockTimer.cleared = true; }
});
const mockTimer = { fn: null, cleared: false };

function makePage() {
  const p = Object.assign({}, pageConfig);
  p.data = JSON.parse(JSON.stringify(pageConfig.data));
  p.setData = function (patch) { Object.assign(this.data, patch); };
  p._pauseTimer = null;
  return p;
}
// 首页卡片：两个目标，用于验证目标选择与倒计时互不干扰
function withCards(p) {
  p.data.cards = [
    { id: 'a', name: '戒烟', icon: '🚭' },
    { id: 'b', name: '戒游戏', icon: '🎮' }
  ];
  return p;
}

ok('openPause：只到准备态，显示 10:00 与「开始暂停」', () => {
  const p = withCards(makePage());
  p.openPause();
  assert.strictEqual(p.data.pauseOpen, true);
  assert.strictEqual(p.data.pauseStage, 'idle');
  assert.strictEqual(p.data.pauseClock, '10:00');
  assert.strictEqual(p.data.pauseTotal, 600);
  assert.strictEqual(p.data.pauseEndAt, 0); // 还没开始计时
  assert.strictEqual(p.data.pauseLabel, '给自己 10 分钟');
  assert.strictEqual(p.data.pausePrimary, '开始暂停');
  assert.strictEqual(p.data.pauseSecondary, '暂时不用');
});

ok('按「开始暂停」才进入计时，文案切到进行中', () => {
  const p = withCards(makePage());
  p.openPause();
  assert.strictEqual(p.data.pauseEndAt, 0);
  p.startPauseTap();
  assert.strictEqual(p.data.pauseStage, 'running');
  assert.ok(p.data.pauseEndAt > Date.now());
  assert.strictEqual(p.data.pauseLabel, '正在暂停');
  assert.strictEqual(p.data.pausePrimary, '暂停中…');
  assert.strictEqual(p.data.pauseSecondary, '结束暂停');
  assert.strictEqual(p.data.pauseDesc, '先把注意力放回当下，不必马上做决定。');
});

ok('进行中重复点「暂停中…」不会重置倒计时', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const endAt = p.data.pauseEndAt;
  p.startPauseTap();
  assert.strictEqual(p.data.pauseEndAt, endAt);
});

ok('倒计时按时间戳推进（后台回来不错乱）', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const realNow = Date.now;
  Date.now = () => p.data.pauseEndAt - 90 * 1000; // 剩 90 秒
  try {
    p.syncPause();
    assert.strictEqual(p.data.pauseClock, '01:30');
    assert.strictEqual(p.data.pauseLeft, 90);
  } finally {
    Date.now = realNow;
  }
});

ok('归零切到结束态：不打分，给「再暂停 / 回到首页」', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const realNow = Date.now;
  Date.now = () => p.data.pauseEndAt + 1000;
  try { p.syncPause(); } finally { Date.now = realNow; }
  assert.strictEqual(p.data.pauseStage, 'done');
  assert.strictEqual(p.data.pauseClock, '00:00');
  assert.strictEqual(p.data.pauseLabel, '缓冲时间结束');
  assert.strictEqual(p.data.pausePrimary, '再暂停 10 分钟');
  assert.strictEqual(p.data.pauseSecondary, '回到首页');
  assert.strictEqual(p.data.pauseDesc, '这 10 分钟，已经留给自己了。');
});

ok('结束态点「再暂停」重新从 10:00 开始', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const realNow = Date.now;
  Date.now = () => p.data.pauseEndAt + 1000;
  try { p.syncPause(); } finally { Date.now = realNow; }
  mockTimer.cleared = false;
  p.startPauseTap();
  assert.strictEqual(p.data.pauseStage, 'running');
  assert.strictEqual(p.data.pauseClock, '10:00');
  assert.strictEqual(p.data.pauseLeft, 600);
  assert.ok(p.data.pauseEndAt > Date.now());
});

ok('提前退出：关闭弹层、清定时器、不写任何记录', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  mockTimer.cleared = false;
  p.closePause();
  assert.strictEqual(p.data.pauseOpen, false);
  assert.strictEqual(mockTimer.cleared, true);
});

ok('准备态直接关掉不启动计时', () => {
  const p = withCards(makePage());
  p.openPause();
  p.closePause();
  assert.strictEqual(p.data.pauseOpen, false);
  assert.strictEqual(p.data.pauseEndAt, 0); // 从未开始
});

ok('进行中点遮罩不关闭（只留「结束暂停」一个出口）', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  p.tapPauseMask();
  assert.strictEqual(p.data.pauseOpen, true);
  p.closePause();
  p.openPause();
  p.tapPauseMask();
  assert.strictEqual(p.data.pauseOpen, false); // 准备态点遮罩可以关
});

ok('切后台回来重新挂上定时器（数字不停住）', () => {
  const p = withCards(makePage());
  p.loadData = () => {}; // 不真的去拉库
  p.openPause();
  p.startPauseTap();
  assert.ok(p._pauseTimer, '开始后应有定时器');
  p.onHide();
  assert.strictEqual(p._pauseTimer, null, '进后台应清掉定时器');
  p.onShow();
  assert.ok(p._pauseTimer, '回前台应重新挂上定时器');
});

ok('暂停全程不碰数据库', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.js'), 'utf8');
  const body = js.slice(js.indexOf('// ---------- 暂停一下'));
  assert.ok(!/addCheckin|addHabit|DB\./.test(body));
});

ok('暂停相关文案无考核意味', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.wxml'), 'utf8');
  // 「这不是打卡，只是给自己一点缓冲。」是否定用法，先摘掉再查禁词（两处分支各出现一次）
  const part = wxml.slice(wxml.indexOf('暂停弹层')).split('这不是打卡，只是给自己一点缓冲。').join('');
  for (const word of ['成功', '失败', '考核', '任务', '打卡']) {
    assert.ok(part.indexOf(word) === -1, '出现考核词：' + word);
  }
});

ok('进行中图标不换色：三态共用 sage-soft + pine', () => {
  const wxss = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.wxss'), 'utf8');
  const icon = wxss.slice(wxss.indexOf('.pause-icon {'), wxss.indexOf('.pause-title'));
  assert.ok(icon.indexOf('indigo') === -1, '图标段不应出现 indigo');
  assert.ok(icon.indexOf('var(--pine)') > -1, '图标应保持 pine');
  assert.ok(!/pi-running/.test(wxss), '不应再保留 pi-running 换色类');
});

ok('进行中主按钮禁用：灰底、不响应按压', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.wxml'), 'utf8');
  const btn = (wxml.match(/<view[^>]*class="pause-primary[^>]*>/) || [''])[0];
  assert.ok(btn.indexOf('pause-primary-off') > -1, '主按钮应带禁用类');
  assert.ok(btn.indexOf("'none'") > -1, '禁用时 hover-class 应为 none');
  const wxss = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.wxss'), 'utf8');
  assert.ok(/\.pause-primary-off\s*\{[^}]*mist-soft/.test(wxss), '禁用态应为 mist-soft 底');
});

console.log(`\n新增功能测试：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
