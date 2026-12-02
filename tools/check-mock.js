// 原型假数据一致性校验：design/mock-data.json（唯一数据源）
//   → 用 miniprogram/utils/stats.js 的真实口径重算
//   → 逐屏比对 design/界面设计原型.html 里的数字、色块、图表比例
// 任何一边改了数据没同步，这里会 FAIL，退出码 1。
const fs = require('fs');
const path = require('path');
const S = require('../miniprogram/utils/stats.js');
const D = require('../miniprogram/utils/date.js');

const root = path.join(__dirname, '..');
const mock = JSON.parse(fs.readFileSync(path.join(root, 'design/mock-data.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'design/界面设计原型.html'), 'utf8');

const T = mock.today;
const habits = mock.habits.map((h) => ({
  _id: h.id,
  name: h.name,
  icon: h.icon,
  startDate: h.startDate,
  periodType: h.periodType,
  limit: h.limit,
  createdAt: h.createdAt
}));
const records = mock.records.map((r) => ({ habitId: r.habitId, date: r.date, count: r.count }));

let fail = 0;
function ok(label, cond, detail) {
  if (cond) console.log('  ✓ ' + label);
  else {
    console.log('  ✗ ' + label + (detail ? '\n      实际/期望：' + detail : ''));
    fail++;
  }
}
function eq(label, got, exp) {
  const pass = JSON.stringify(got) === JSON.stringify(exp);
  ok(label, pass, pass ? '' : JSON.stringify(got) + ' ≠ ' + JSON.stringify(exp));
}

// 原型色块类 ↔ 代码 state 的映射
function barClass(cell) {
  if (cell.state === 'broken') return cell.count > 1 ? 'b-broken-2' : 'b-broken';
  if (cell.state === 'clean') return 'b-clean';
  if (cell.state === 'today') return 'b-today';
  if (cell.state === 'beforeStart') return 'b-before';
  return 'b-future';
}

// 截取某一屏的 HTML 片段
function screen(no, from, to) {
  const a = html.indexOf(from);
  const b = to ? html.indexOf(to) : html.length;
  return a < 0 || b < 0 ? '' : html.slice(a, b);
}

console.log('数据源：' + mock.habits.length + ' 个戒断目标 / ' + mock.records.length + ' 条记录 / 今天 ' + T + '（周' + D.weekdayLabel(T) + '）');

// ---------- 01 首页 ----------
console.log('--- 01 首页 ---');
const home = screen('01', '01 · 首页', '01e · 首页空态');
const [, hm, hd] = T.split('-');
ok('顶部日期与星期', home.indexOf(`${Number(hm)}月${Number(hd)}日 · 周${D.weekdayLabel(T)}`) > -1);
ok('首页暂停入口与问候语同行靠右（原型）', home.indexOf('class="hero-row"') > -1
  && home.indexOf('class="pause-entry"') > -1 && home.indexOf('class="pe-clock"') > -1
  && home.indexOf('暂停一下') > -1);

// 空态屏：文档 v1.3 说「UI 实现时一并补齐」，这里锁住原型与真机同一套文案
const emptyScreen = screen('01e', '01e · 首页空态', '01b · 暂停一下');
ok('首页空态：虚线圆 + 引导文案 + 创建按钮（原型）', emptyScreen.indexOf('class="empty-ic"') > -1
  && emptyScreen.indexOf('还没有戒断目标') > -1
  && emptyScreen.indexOf('点此创建第一个戒断目标') > -1
  && emptyScreen.indexOf('去创建 +') > -1
  && emptyScreen.indexOf('◌') === -1);

const pauseScreen = screen('01b', '01b · 暂停一下', '01c · 暂停一下');
ok('暂停准备态：先看时长再开始，文案不评价（原型）', pauseScreen.indexOf('先暂停一下') > -1
  && pauseScreen.indexOf('不用急着做决定，给自己一点时间。') > -1
  && pauseScreen.indexOf('10:00') > -1 && pauseScreen.indexOf('给自己 10 分钟') > -1
  && pauseScreen.indexOf('开始暂停') > -1 && pauseScreen.indexOf('暂时不用') > -1
  && pauseScreen.indexOf('这不是打卡，只是给自己一点缓冲。') > -1
  && pauseScreen.indexOf('class="pause-icon"') > -1 && pauseScreen.indexOf('›') === -1);
const pauseRun = screen('01c', '01c · 暂停一下', '01d · 暂停一下');
ok('暂停进行态：图标不换色、主按钮禁用、出口只剩「结束暂停」（原型）', pauseRun.indexOf('pause-panel running') > -1
  && pauseRun.indexOf('class="pause-icon"') > -1 && pauseRun.indexOf('pause-primary is-off') > -1
  && pauseRun.indexOf('正在暂停') > -1 && pauseRun.indexOf('暂停中…') > -1
  && pauseRun.indexOf('结束暂停') > -1 && pauseRun.indexOf('class="pause-fill"') === -1);
const pauseDone = screen('01d', '01d · 暂停一下', '02 · 破戒记录页');
ok('暂停结束态：不打分，只给下一步（原型）', pauseDone.indexOf('这 10 分钟，已经留给自己了。') > -1
  && pauseDone.indexOf('00:00') > -1 && pauseDone.indexOf('缓冲时间结束') > -1
  && pauseDone.indexOf('再暂停 10 分钟') > -1 && pauseDone.indexOf('回到首页') > -1
  && pauseDone.indexOf('不需要给这段时间打分，接下来由你决定。') > -1
  && pauseDone.indexOf('现在还想破戒吗') === -1);
const cards = home.split('<div class="habit"').slice(1);
eq('卡片数量', cards.length, habits.length);
habits.forEach((h, i) => {
  const card = cards[i] || '';
  const cells = S.weekCells(h, records, T);
  const streak = (card.match(/streak-num num[^>]*>(\d+)</) || [])[1];
  const parts = S.streakParts(h, records, T);
  eq(`${h.name} 连续天数`, streak, String(parts.days));
  ok(`${h.name} 连续天数主句`, card.indexOf('<span class="streak-lead">已经坚持了</span>') > -1
    && card.indexOf(`<span class="streak-num num"${h.name === '戒熬夜' ? ' style="color:var(--clay)"' : ''}>${parts.days}</span><span class="streak-unit">天</span>`) > -1);
  if (parts.compare) {
    ok(`${h.name} 对比句`, card.indexOf(`class="streak-compare">${parts.compare}</div>`) > -1, parts.compare);
  } else {
    ok(`${h.name} 无对比句（当前未超上次）`, card.indexOf('class="streak-compare"') === -1);
  }
  const bars = Array.from(card.matchAll(/class="bar (b-[\w-]+)"/g)).map((m) => m[1]);
  eq(`${h.name} 周视图七格`, bars, cells.map(barClass));
  const cnt = card.match(/本周破戒 <b class="([\w- ]+)">(\d+)<\/b> \/ (\d+) 次/);
  const pc = S.periodCount(h, records, T);
  const over = S.isOverLimit(h, records, T);
  eq(`${h.name} 本周次数`, cnt ? [cnt[1], cnt[2], cnt[3]] : null, [over ? 'cnt-clay num' : 'num', String(pc), String(h.limit)]);
  eq(`${h.name} 状态标签`, card.indexOf(over ? 'chip-over">已超限' : 'chip-ok">正常') > -1, true);
});

// ---------- 04 单卡统计 ----------
console.log('--- 04 单卡统计（' + habits[0].name + '）---');
const a = habits[0];
const det = S.habitDetail(a, records, T);
const d04 = screen('04', '04 · 单卡统计页', '05 · 记录明细页');
const mmdd = a.startDate.slice(5);
ok('起始日副标题', d04.indexOf(`每周不超过 ${a.limit} 次 · 始于 ${mmdd}`) > -1);
ok('起始日', d04.indexOf(`<div class="k">起始日</div><div class="v sm num">${mmdd}</div>`) > -1);
ok('当前已戒', d04.indexOf(`<div class="k">当前已戒</div><div class="v num">${det.cleanDays}<span class="u"> 天</span>`) > -1);
ok('最长已戒', d04.indexOf(`<div class="k">最长已戒</div><div class="v num">${det.longestDays}<span class="u"> 天</span>`) > -1);
ok('合计破戒', d04.indexOf(`<div class="k">合计破戒</div><div class="v num" style="color:var(--clay)">${det.total}<span class="u"> 次</span>`) > -1);
ok('达成目标', d04.indexOf(`<div class="k">达成目标</div><div class="v num">${det.achieved}<span class="u"> 次</span>`) > -1);

// 近 7 周期趋势：原型数字必须由真实 stats.js 反算，防止假数据与代码对不上
const deck = S.recentPeriodTrend(a, records.concat([{
  habitId: mock.resultCard.habitId, date: mock.resultCard.date, count: mock.resultCard.count
}]), T, 7);
ok('趋势图标题存在、图例已移除（原型）', d04.indexOf(`最近 ${deck.data.length} 个周期的破戒次数`) > -1
  && d04.indexOf('trend-legend') === -1 && d04.indexOf('每周上限') === -1);
// 横轴改成周期序号（第1周…）+ 本期「本周」，压在柱底的次数已删，改为详情行
const trendLabels = Array.from(d04.matchAll(/class="trend-label num[^"]*">([^<]+)<\/div>/g)).map((m) => m[1]);
eq('趋势图横轴为周期序号 + 本期标签', trendLabels, deck.data.map((d) => d.label));
const deckPick = deck.data[deck.data.length - 1];
ok('趋势图默认选中本期，详情行带「进行中」（原型）', deckPick.current === true
  && d04.indexOf(`<span class="trend-detail-range num">${deckPick.range}<span class="trend-now">进行中</span></span>`) > -1);
const deckDetail = d04.match(/<span class="trend-detail-count num[^"]*">(\d+) 次<\/span>/);
eq('趋势图详情行次数与所选周期一致', deckDetail ? deckDetail[1] : null, String(deckPick.count));
ok('趋势图不再把次数压在柱底（原型）', d04.indexOf('trend-num') === -1);
// 上限虚线已删：图上只留柱子，不再有 limit 参考线
ok('趋势图已无上限虚线（原型）', d04.indexOf('trend-limit') === -1 && d04.indexOf('上限') === -1);
// 纵轴改为按实际次数峰值：最大值那根柱子撑满绘图区
ok('趋势图柱高按峰值归一（原型）',
  (d04.match(/style="height:100%"/g) || []).length === deck.data.filter((d) => d.count === deck.max).length);
ok('空周期用灰色矮柱（原型）',
  (d04.match(/class="trend-bar trend-bar-zero"/g) || []).length === deck.data.filter((d) => d.zero).length);
ok('本期柱用浅色区分且只有一根（原型）',
  (d04.match(/trend-bar trend-bar-now/g) || []).length === 1
  && d04.indexOf('class="trend-bar trend-bar-now"') > -1);

const month = T.slice(0, 7);
ok('月历月份标题', d04.indexOf(`${T.slice(0, 4)} 年 ${Number(T.slice(5, 7))} 月`) > -1);
const calExpected = S.monthCells(a, records, month, T)
  .flat()
  .filter(Boolean)
  .map((c) => ({
    cls: { broken: c.count > 1 ? 'c-broken-2' : 'c-broken', clean: 'c-clean', today: 'c-today', beforeStart: 'c-before', future: 'c-future' }[c.state],
    day: String(c.day)
  }));
const calGot = Array.from(d04.matchAll(/cal-cell (c-[\w-]+)">(\d+)</g)).map((m) => ({ cls: m[1], day: m[2] }));
eq('月历逐格状态', calGot, calExpected);
const padGot = (d04.match(/cal-grid">([\s\S]*?)<div class="cal-cell/) || ['', ''])[1].split('<div></div>').length - 1;
eq('月历首行占位格数', padGot, (D.monthFirstWeekday(month) === 0 ? 6 : D.monthFirstWeekday(month) - 1));

// ---------- 05 记录明细 ----------
console.log('--- 05 记录明细（' + a.name + '）---');
const d05 = screen('05', '05 · 记录明细页', '06 · 总体统计页');
const mine = mock.records.filter((r) => r.habitId === a._id).sort((x, y) => (x.date < y.date ? 1 : -1));
const latestMonth = mine.length ? mine[0].date.slice(0, 7) : T.slice(0, 7);
const inMonth = mine.filter((r) => r.date.slice(0, 7) === latestMonth);
const monthSum = inMonth.reduce((s, r) => s + r.count, 0);
ok('筛选月份', d05.indexOf(`${latestMonth.slice(0, 4)} 年 ${Number(latestMonth.slice(5))} 月`) > -1);
eq('条目数', (d05.match(/class="log-item"/g) || []).length, inMonth.length);
eq(
  '条目日期（倒序）',
  Array.from(d05.matchAll(/class="d num">(\d+)</g)).map((m) => m[1]),
  inMonth.map((r) => r.date.slice(8))
);
eq(
  '条目次数',
  Array.from(d05.matchAll(/class="c num">破戒 (\d+) 次</g)).map((m) => m[1]),
  inMonth.map((r) => String(r.count))
);
ok('底部汇总', d05.indexOf(`${Number(latestMonth.slice(5))} 月 · ${inMonth.length} 条记录 · 破戒 ${monthSum} 次`) > -1);

// ---------- 06 总体统计 ----------
console.log('--- 06 总体统计 ---');
const d06 = screen('06', '06 · 总体统计页');
const sum = S.overallSummary(habits, records, T);
ok('当前连续未破戒', d06.indexOf(`>${sum.cleanDays}<span class="u"> 天</span>`) > -1);
ok('累计破戒', d06.indexOf(`>${sum.totalCount}<span class="u"> 次</span>`) > -1);
ok('进行中目标数', d06.indexOf(`>${sum.habitCount}<span class="u"> 个</span>`) > -1);
ok('坚持最久', d06.indexOf(`${sum.longest.habit.icon} ${sum.longest.habit.name} · ${sum.longest.days} 天`) > -1);
const trend = S.monthlyTrend(records, T, 6);
eq(
  '六柱高度',
  Array.from(d06.matchAll(/class="bv( hot)?" style="height:(\d+)%"/g)).map((m) => Number(m[2])),
  trend.data.map((d) => Math.round((d.count / trend.max) * 100))
);
eq(
  '六柱最高月标红',
  Array.from(d06.matchAll(/class="bv( hot)?" style="height:\d+%"/g)).map((m) => !!m[1]),
  trend.data.map((d) => d.count === trend.max)
);
const cmp = S.habitMonthCompare(habits, records, month, T);
eq(
  '本月对比（降序）',
  Array.from(d06.matchAll(/<span>([^<]+)<\/span><span class="num">(\d+) 次<\/span>/g)).map((m) => m[1] + '=' + m[2]),
  cmp.list.map((x) => `${x.habit.icon} ${x.habit.name}=${x.count}`)
);
eq(
  '本月对比条宽',
  Array.from(d06.matchAll(/class="fill( hot)?" style="width:(\d+)%"/g)).map((m) => Number(m[2])),
  cmp.list.map((x) => Math.round((x.count / cmp.max) * 100))
);

// ---------- 02 破戒记录页 ----------
console.log('--- 02 破戒记录页（' + a.name + '）---');
const d02 = screen('02', '02 · 破戒记录页', '02b · 破戒结果卡（保存后）');
ok('目标提示（起始日/周期）', d02.indexOf(`始于 ${a.startDate} · 每周不超过 ${a.limit} 次`) > -1);
ok('日期默认今天', d02.indexOf(`${T} · 今天`) > -1);
ok('最早可选 = 起始日', d02.indexOf(`最早可选 ${a.startDate.slice(5)}（戒断起点）`) > -1);
ok('原型导航栏=记录一次', d02.indexOf('<span class="title">记录一次</span>') > -1);
ok('原型次数 label=发生次数', d02.indexOf('<label>发生次数 <span class="req">*</span></label>') > -1);

// ---------- 02b 破戒结果卡 ----------
console.log('--- 02b 破戒结果卡（' + a.name + '）---');
const d02b = screen('02b', '02b · 破戒结果卡（保存后）', '03 · 戒断目标管理页');
const rc = mock.resultCard;
const rch = habits.find((h) => h._id === rc.habitId);
const rcAfter = records.concat([{ habitId: rc.habitId, date: rc.date, count: rc.count }]);
const rcBeforeDays = S.cleanDaysBefore(rch, records, rc.date);
const rcLongest = S.longestCleanDays(rch, rcAfter, rc.date);
const rcUsed = S.periodCount(rch, rcAfter, rc.date);
const rcOver = S.isOverLimit(rch, rcAfter, rc.date);
ok('结果卡破戒前连续天数', d02b.indexOf(`<div class="result-days num">${rcBeforeDays}<span class="result-unit"> 天</span></div>`) > -1, String(rcBeforeDays));
ok('结果卡顶部说明', d02b.indexOf('<div class="result-caption">上一次连续坚持</div>') > -1);
ok('结果卡箭头为实心箭头（非空字形）', d02b.indexOf('<div class="result-arrow-line"></div>') > -1 && d02b.indexOf('<div class="result-arrow-head"></div>') > -1 && d02b.indexOf('result-arrow-head">›') === -1);
ok('结果卡行动文案', d02b.indexOf('<div class="result-action">重新开始</div>') > -1);
ok('结果卡已保存说明', d02b.indexOf('<div class="result-saved">本次记录已保存</div>') > -1);
ok('结果卡分隔线', d02b.indexOf('<div class="result-divider"></div>') > -1);
ok('结果卡历史最长记录', d02b.indexOf(`<span>历史最长记录</span><span class="num">${rcLongest} 天</span>`) > -1, String(rcLongest));
ok('结果卡本周记录', d02b.indexOf(`<span>本周记录</span><span class="num${rcOver ? ' result-over' : ''}">${rcUsed} / ${rch.limit} 次</span>`) > -1, `${rcUsed}/${rch.limit}`);
ok('结果卡已删累计坚持行', d02b.indexOf('累计坚持') === -1);
ok('结果卡无旧版结语/图标行', d02b.indexOf('result-tip') === -1 && d02b.indexOf('result-icon') === -1);
ok('结果卡三栏等高对齐（原型）', (d02b.match(/class="result-top"/g) || []).length === 2 && html.indexOf('.result-top{height:25px;display:flex;align-items:center}') > -1 && html.indexOf('.result-arrow{flex:0 0 auto;height:25px;') > -1);
ok('结果卡按钮', d02b.indexOf('>行</div>') > -1);
const recWxml = fs.readFileSync(path.join(root, 'miniprogram/pages/record/record.wxml'), 'utf8');
ok('真机存在对应结果卡结构', recWxml.indexOf('class="result-mask"') > -1
  && recWxml.indexOf('result-days') > -1
  && recWxml.indexOf('result-divider') > -1
  && recWxml.indexOf('历史最长记录') > -1
  && recWxml.indexOf('{{result.usedText}}记录') > -1
  && recWxml.indexOf('本周记录') === -1
  && recWxml.indexOf('累计坚持') === -1
  && recWxml.indexOf('>行</view>') > -1
  && recWxml.indexOf('class="result-compare"') > -1
  && recWxml.indexOf('class="result-arrow-line"') > -1
  && recWxml.indexOf('class="result-icon"') === -1
  && (recWxml.match(/class="result-top"/g) || []).length === 2);
const recWxss = fs.readFileSync(path.join(root, 'miniprogram/pages/record/record.wxss'), 'utf8');
ok('结果卡三栏等高对齐（真机）', /\.result-top\s*\{[^}]*height:\s*60rpx;[^}]*align-items:\s*center/.test(recWxss) && /\.result-arrow\s*\{[^}]*height:\s*60rpx;[^}]*align-items:\s*center/.test(recWxss));
ok('结果卡层级：数字大于行动词（原型）', html.indexOf('.result-days{font-size:var(--t-num-2)') > -1 && html.indexOf('.result-action{font-size:var(--t-body)') > -1);
ok('结果卡层级：数字大于行动词（真机）', /\.result-days\s*\{[^}]*font-size:\s*var\(--t-num-2\)/.test(recWxss) && /\.result-action\s*\{[^}]*font-size:\s*var\(--t-body\)/.test(recWxss));
ok('结果卡箭头可辨识（原型）', html.indexOf('.result-arrow-line{width:12px;height:2px;background:var(--sub)') > -1 && html.indexOf('.result-arrow-head{width:0;height:0;border-top:4px solid transparent;') > -1 && html.indexOf('border-left:6px solid var(--sub)') > -1);
ok('结果卡箭头可辨识（真机）', /\.result-arrow-line\s*\{[^}]*height:\s*4rpx;[^}]*background:\s*var\(--sub\)/.test(recWxss) && /\.result-arrow-head\s*\{[^}]*border-left:\s*14rpx solid var\(--sub\)/.test(recWxss));
const recJs = fs.readFileSync(path.join(root, 'miniprogram/pages/record/record.js'), 'utf8');
const recJson = JSON.parse(fs.readFileSync(path.join(root, 'miniprogram/pages/record/record.json'), 'utf8'));
ok('真机导航栏=记录一次', recJson.navigationBarTitleText === '记录一次' && recJs.indexOf("title: '记录一次'") > -1);
ok('真机次数 label=发生次数', recWxml.indexOf('<label>发生次数 <text class="req">*</text></label>') > -1);

// ---------- 03 戒断目标管理页 ----------
console.log('--- 03 戒断目标管理页 ---');
const d03 = screen('03', '03 · 戒断目标管理页', '04 · 单卡统计页');
habits.forEach((h) => {
  ok(`${h.name} 起始日/周期`, d03.indexOf(`始于 ${h.startDate.slice(5)} · 每周 ≤ ${h.limit} 次`) > -1);
});
ok('编辑表单开始日期与起始日一致', d03.indexOf(`>${a.startDate}</div>`) > -1);

// ---------- 文案卫生：内部代号不得进入界面 ----------
console.log('--- 界面文案：内部代号零泄漏 ---');
const protoCopyStart = html.indexOf('01 · 首页');
const protoCopyEnd = html.indexOf('<div class="footnote"');
const protoCopy = protoCopyStart >= 0 && protoCopyEnd > protoCopyStart
  ? html.slice(protoCopyStart, protoCopyEnd)
  : '';
ok('原型界面文案无 C1~C5 编号', !/C[1-5]/.test(protoCopy));
ok('原型界面文案无「上限次数 X」', protoCopy.indexOf('上限次数 X') === -1);
const idxWxml = fs.readFileSync(path.join(root, 'miniprogram/pages/index/index.wxml'), 'utf8');
ok('真机首页新文案结构', idxWxml.indexOf('streak-lead') > -1
  && idxWxml.indexOf('streakCompare') > -1
  && idxWxml.indexOf('天未破戒') === -1);
const wxmlCopy = ['habits', 'record', 'index']
  .map((n) => fs.readFileSync(path.join(root, `miniprogram/pages/${n}/${n}.wxml`), 'utf8'))
  .join('\n')
  .replace(/<!--[\s\S]*?-->/g, ''); // 代码注释允许保留需求编号
ok('真机表单文案无 C1~C5 编号', !/C[1-5]/.test(wxmlCopy));
ok('真机表单文案无「上限次数 X」', !/上限次数\s*X/.test(wxmlCopy));

// 空态图形：四个空态页统一用 app.wxss 的虚线圆，不再各页写 ◌ 字形
const appWxss = fs.readFileSync(path.join(root, 'miniprogram/app.wxss'), 'utf8');
ok('真机空态用统一虚线圆（无 ◌ 字形）', appWxss.indexOf('.empty-ic') > -1
  && /\.empty-ic\s*\{[^}]*dashed/.test(appWxss)
  && ['index', 'stats', 'records', 'habits'].every((n) => {
    const w = fs.readFileSync(path.join(root, `miniprogram/pages/${n}/${n}.wxml`), 'utf8');
    const s = fs.readFileSync(path.join(root, `miniprogram/pages/${n}/${n}.wxss`), 'utf8');
    return w.indexOf('<view class="empty-ic"></view>') > -1 && s.indexOf('.empty-ic') === -1;
  }));

// ---------- 新增功能：真机结构 ----------
const idxJs = fs.readFileSync(path.join(root, 'miniprogram/pages/index/index.js'), 'utf8');
ok('真机首页暂停入口与弹层', idxWxml.indexOf('class="hero-row"') > -1
  && idxWxml.indexOf('class="pause-entry"') > -1 && idxWxml.indexOf('class="pe-clock"') > -1
  && idxWxml.indexOf('pauseClock') > -1 && idxWxml.indexOf('pause-primary') > -1
  && idxWxml.indexOf('startPauseTap') > -1);
// 三态文案集中在 JS 的 pauseCopy()，WXML 只有一套结构
ok('真机暂停三态文案与原型一致', ['不用急着做决定，给自己一点时间。', '先把注意力放回当下，不必马上做决定。',
  '已经留给自己了', '缓冲时间结束', '再暂停', '回到首页', '不需要给这段时间打分，接下来由你决定。',
  '这不是打卡，只是给自己一点缓冲。'].filter((t) => idxJs.indexOf(t) === -1).length === 0);
ok('进行中点遮罩不关闭（只留一个出口）', idxJs.indexOf('tapPauseMask') > -1
  && idxJs.indexOf("pauseStage === 'running') return") > -1);
ok('暂停按时间戳倒计时、不写库', idxJs.indexOf('pauseEndAt - Date.now()') > -1
  && !/DB\.(addCheckin|addHabit)/.test(idxJs.slice(idxJs.indexOf('openPause'))));

const dsWxml = fs.readFileSync(path.join(root, 'miniprogram/pages/habit-stats/habit-stats.wxml'), 'utf8');
const dsJs = fs.readFileSync(path.join(root, 'miniprogram/pages/habit-stats/habit-stats.js'), 'utf8');
ok('真机单卡页趋势图结构（无上限虚线）', dsWxml.indexOf('trend.data') > -1
  && dsWxml.indexOf('trend-bar-zero') > -1 && dsWxml.indexOf('trend-bar-now') > -1
  && dsWxml.indexOf('trend-limit') === -1);
ok('真机趋势图标题按实际周期数，不写死 7', dsWxml.indexOf('最近 {{trend.data.length}} 个周期') > -1);
// 次数改由详情行承载：点柱子切换，不再压在柱底
ok('真机趋势图点柱子看详情', dsWxml.indexOf('bindtap="pickTrend"') > -1
  && dsWxml.indexOf('trend-detail-range') > -1 && dsWxml.indexOf('trend.pick') > -1
  && dsWxml.indexOf('trend-num') === -1 && dsWxml.indexOf('trend-legend') === -1);
ok('趋势数据来自 stats.js 而非页面自算', dsJs.indexOf('S.recentPeriodTrend(') > -1
  && !/weekStart|monthFirst/.test(dsJs));
ok('表单 label 原型与真机一致', d03.indexOf('从哪天开始戒') > -1 && d03.indexOf('>目标周期<') > -1);

console.log('');
if (fail) {
  console.log('原型数据校验：' + fail + ' 项不一致，请按 design/mock-data.json 重算后更新原型');
  process.exit(1);
}
console.log('原型数据校验：全部通过（数字、色块、图表比例与代码口径一致）');
