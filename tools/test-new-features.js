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

ok('周：只取已结束周期，当前周不计', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.start),
    ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);
  assert.strictEqual(t.data.length, 4);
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

ok('周：超限标记与虚线位置（limit=2, max=3 → 67%）', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.strictEqual(t.data[1].over, true);      // 3 > 2
  assert.strictEqual(t.data[3].over, false);     // 0 <= 2
  assert.strictEqual(t.limit, 2);
  assert.strictEqual(t.limitPct, 67);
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

ok('日：最近已结束自然日，不含今天', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.start),
    ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23']);
  assert.deepStrictEqual(t.data.map((d) => d.count), [1, 0, 2, 0]);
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

ok('月：最近已结束自然月，不含当前月', () => {
  const t = S.recentPeriodTrend(monthHabit, monthRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1月', '第2月', '第3月', '第4月', '第5月']);
  assert.deepStrictEqual(t.data.map((d) => d.count), [1, 0, 4, 0, 0]);
});

ok('改上限后按新 limit 重算（limit 3→5，超限取消）', () => {
  const changed = Object.assign({}, monthHabit, { limit: 5 });
  const t = S.recentPeriodTrend(changed, monthRecs, T, 7);
  assert.strictEqual(t.limit, 5);
  assert.strictEqual(t.data[2].over, false);
  assert.strictEqual(t.limitPct, 100); // max 提到 5，虚线仍在图内
});

ok('删除记录后图表同步更新（去掉 8 月那条 → 归零）', () => {
  const left = monthRecs.filter((r) => r.date !== '2026-08-03');
  const t = S.recentPeriodTrend(monthHabit, left, T, 7);
  assert.strictEqual(t.data[2].count, 0);
  assert.strictEqual(t.data[2].zero, true);
  assert.strictEqual(t.max, 3); // 上限仍在，虚线不越界
});

ok('无任何记录：全 0、不报错、虚线按上限定位', () => {
  const t = S.recentPeriodTrend(monthHabit, [], T, 7);
  assert.strictEqual(t.data.length, 5);
  assert.ok(t.data.every((d) => d.zero && d.count === 0));
  assert.strictEqual(t.limitPct, 100);
});

ok('起点就是今天：无已结束周期，返回空数组', () => {
  const h = Object.assign({}, dayHabit, { startDate: T });
  const t = S.recentPeriodTrend(h, [], T, 7);
  assert.deepStrictEqual(t.data, []);
});

ok('最多取 7 个周期', () => {
  const h = Object.assign({}, monthHabit, { startDate: '2025-01-10' });
  const t = S.recentPeriodTrend(h, [], T, 7);
  assert.strictEqual(t.data.length, 7);
  assert.strictEqual(t.data[0].label, '第1月');
  assert.strictEqual(t.data[6].label, '第7月');
});

ok('横轴是周期序号，不是具体日期：周用第N周', () => {
  const t = S.recentPeriodTrend(weekHabit, weekRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1周', '第2周', '第3周', '第4周']);
});

ok('横轴序号：日类型用第N天', () => {
  const t = S.recentPeriodTrend(dayHabit, dayRecs, T, 7);
  assert.deepStrictEqual(t.data.map((d) => d.label), ['第1天', '第2天', '第3天', '第4天']);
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

ok('默认选中最近一个已结束周期', () => {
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

ok('openPause：只到准备态，默认选中第一个目标，显示 10:00', () => {
  const p = withCards(makePage());
  p.openPause();
  assert.strictEqual(p.data.pauseOpen, true);
  assert.strictEqual(p.data.pauseStage, 'idle');
  assert.strictEqual(p.data.pauseHabitId, 'a');
  assert.strictEqual(p.data.pauseClock, '10:00');
  assert.strictEqual(p.data.pauseTotal, 600);
  assert.strictEqual(p.data.pauseEndAt, 0); // 还没开始计时
});

ok('按「开始暂停」才进入倒计时', () => {
  const p = withCards(makePage());
  p.openPause();
  assert.strictEqual(p.data.pauseEndAt, 0);
  p.startPauseTap();
  assert.strictEqual(p.data.pauseStage, 'countdown');
  assert.ok(p.data.pauseEndAt > Date.now());
  assert.strictEqual(p.data.pauseHint, '还剩 10 分 0 秒');
});

ok('换目标不重置倒计时', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const endAt = p.data.pauseEndAt;
  p.pickPauseHabit({ currentTarget: { dataset: { id: 'b' } } });
  assert.strictEqual(p.data.pauseHabitId, 'b');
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
    assert.strictEqual(p.data.pauseHint, '还剩 1 分 30 秒');
    assert.strictEqual(p.data.pauseLeft, 90);
  } finally {
    Date.now = realNow;
  }
});

ok('倒计时归零切到询问阶段，显示两选项', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  const realNow = Date.now;
  Date.now = () => p.data.pauseEndAt + 1000;
  try { p.syncPause(); } finally { Date.now = realNow; }
  assert.strictEqual(p.data.pauseStage, 'ask');
  assert.strictEqual(p.data.pauseClock, '00:00');
  assert.strictEqual(p.data.pauseHint, '');
});

ok('提前退出：关闭弹层、清定时器、不写任何记录', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  mockTimer.cleared = false;
  p.closePause();
  assert.strictEqual(p.data.pauseOpen, false);
  assert.strictEqual(mockTimer.cleared, true);
  assert.strictEqual(typeof p.data.pauseClock, 'string');
});

ok('准备态直接关掉不启动计时', () => {
  const p = withCards(makePage());
  p.openPause();
  mockTimer.cleared = false;
  p.closePause();
  assert.strictEqual(p.data.pauseOpen, false);
  assert.strictEqual(p.data.pauseEndAt, 0); // 从未开始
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

ok('反馈后关闭，不新增 checkins 字段', () => {
  const p = withCards(makePage());
  p.openPause();
  p.startPauseTap();
  p.pauseFeedback();
  assert.strictEqual(p.data.pauseOpen, false);
  const js = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.js'), 'utf8');
  assert.ok(!/addCheckin|DB\.add/.test(js.slice(js.indexOf('openPause'))));
});

ok('暂停相关文案无考核意味', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'miniprogram/pages/index/index.wxml'), 'utf8');
  // 「这不是打卡，只是给自己一点缓冲。」是否定用法，先摘掉再查禁词（两处分支各出现一次）
  const part = wxml.slice(wxml.indexOf('暂停弹层')).split('这不是打卡，只是给自己一点缓冲。').join('');
  for (const word of ['成功', '失败', '考核', '任务', '打卡']) {
    assert.ok(part.indexOf(word) === -1, '出现考核词：' + word);
  }
});

console.log(`\n新增功能测试：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
