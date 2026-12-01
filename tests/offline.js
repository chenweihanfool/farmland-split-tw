// node tests/offline.js — 內網運行檢查：在「斷網」環境開啟散佈檔 耕地分割分析.html，確認
//   1. 檔案內沒有任何外部資源（http/https、CDN、外部字型）
//   2. 開啟、分析、列印過程中沒有任何對外連線、沒有 JS 錯誤
//   3. 畫面版本號與版本歷程最上面一筆一致
//   4. 用假資料（非真實統編）跑判定規則，結果符合預期；每份結果都有套繪管制提醒
//   5. 小圖示內嵌、輸入檢查、快捷鍵、清除
// 需要 Playwright（雲端環境已內建；本機可 npm i -D playwright）。
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const FILE = path.join(__dirname, '..', '耕地分割分析.html');
const html = fs.readFileSync(FILE, 'utf8');
const fails = [];
const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) fails.push(name); };

// --- 1. 靜態檢查 ---
const ext = html.match(/(?:src|href)\s*=\s*["']?(?:https?:)?\/\/[^"'\s>]+|@import|url\(\s*["']?(?:https?:)?\/\//gi) || [];
check('檔案內沒有外部資源參照', ext.length === 0, ext.join(' '));

// --- 假資料 ---
const rec = (d, r, rc, act, n, id, seq) => [
  '部別 所有權部', '異動別 ' + act, '段小段 測試段', '地建號 0001-0000', '登記次序 ' + (seq || '0001'),
  d ? '登記日期 ' + d + ' 登記原因 ' + r : '登記原因 ' + r,
  '權利人統一編號 ' + id, '權利人 ' + n, '收件字號 ' + rc, ''].join('\n');
const CASES = [
  { name: '修正前甲乙丙，其後乙丙賣給丁戊 → 甲尚存，A＝3，答 3 筆', want: { A: 3, B: 0, D: 3, best: 3 }, recs: [
    rec('080年01月01日', '買賣', '080測1', '新增', '甲', 'T1'), rec('080年01月01日', '買賣', '080測1', '新增', '乙', 'T2', '0002'),
    rec('080年01月01日', '買賣', '080測1', '新增', '丙', 'T3', '0003'),
    rec('095年05月01日', '買賣', '095測9', '刪除', '乙', 'T2'), rec('095年05月01日', '買賣', '095測9', '刪除', '丙', 'T3'),
    rec('095年05月01日', '買賣', '095測9', '新增', '丁', 'T4'), rec('095年05月01日', '買賣', '095測9', '新增', '戊', 'T5')] },
  { name: '89.1.4 當日登記算修正前；繼承人之一賣給外人 → 整個繼承分支不計', want: { A: 2, B: 0, D: 4, best: 2 }, recs: [
    rec('089年01月04日', '買賣', '089測1', '新增', '甲', 'T1'), rec('089年01月04日', '買賣', '089測1', '新增', '乙', 'T2', '0002'),
    rec('112年03月01日', '繼承', '112測5', '刪除', '乙', '*T2'),
    rec('112年03月01日', '繼承', '112測5', '新增', '乙一', 'T3'), rec('112年03月01日', '繼承', '112測5', '新增', '乙二', 'T4'),
    rec('112年03月01日', '繼承', '112測5', '新增', '乙三', 'T5'),
    rec('113年03月01日', '買賣', '113測5', '刪除', '乙一', 'T3'), rec('113年03月01日', '買賣', '113測5', '新增', '己', 'T6')] },
  { name: '89.1.4 後繼承三人、未移轉外人 → B＝3', want: { A: 0, B: 3, D: 3, best: 3 }, recs: [
    rec('100年01月01日', '買賣', '100測1', '新增', '父', 'T1'),
    rec('112年03月01日', '繼承', '112測5', '刪除', '父', '*T1'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒一', 'T2'), rec('112年03月01日', '繼承', '112測5', '新增', '兒二', 'T3'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒三', 'T4')] },
  { name: '修正前甲乙丙，99 甲乙賣給非共有人，100 丙由一人繼承 → 不能分割', want: { A: 0, B: 0, D: 3, best: 0 }, recs: [
    rec('080年01月01日', '買賣', '080測1', '新增', '甲', 'T1'), rec('080年01月01日', '買賣', '080測1', '新增', '乙', 'T2', '0002'),
    rec('080年01月01日', '買賣', '080測1', '新增', '丙', 'T3', '0003'),
    rec('099年05月01日', '買賣', '099測9', '刪除', '甲', 'T1'), rec('099年05月01日', '買賣', '099測9', '刪除', '乙', 'T2'),
    rec('099年05月01日', '買賣', '099測9', '新增', '丁', 'T4'), rec('099年05月01日', '買賣', '099測9', '新增', '戊', 'T5'),
    rec('100年05月01日', '繼承', '100測9', '刪除', '丙', '*T3'), rec('100年05月01日', '繼承', '100測9', '新增', '丙子', 'T6')] },
  { name: '89 後買入丁戊，各自由一人繼承 → 不增加筆數，B＝0', want: { A: 0, B: 0, D: 2, best: 0 }, recs: [
    rec('095年01月01日', '買賣', '095測1', '新增', '丁', 'T4'), rec('095年01月01日', '買賣', '095測1', '新增', '戊', 'T5', '0002'),
    rec('100年05月01日', '繼承', '100測9', '刪除', '丁', '*T4'), rec('100年05月01日', '繼承', '100測9', '新增', '丁子', 'T6'),
    rec('101年05月01日', '繼承', '101測9', '刪除', '戊', '*T5'), rec('101年05月01日', '繼承', '101測9', '新增', '戊子', 'T7')] },
  { name: '三人繼承後兒一死亡由孫一人繼承 → 承受地位，仍 B＝3', want: { A: 0, B: 3, D: 3, best: 3 }, recs: [
    rec('100年01月01日', '買賣', '100測1', '新增', '父', 'T1'),
    rec('112年03月01日', '繼承', '112測5', '刪除', '父', '*T1'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒一', 'T2'), rec('112年03月01日', '繼承', '112測5', '新增', '兒二', 'T3'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒三', 'T4'),
    rec('114年03月01日', '繼承', '114測5', '刪除', '兒一', '*T2'), rec('114年03月01日', '繼承', '114測5', '新增', '孫', 'T5')] },
  { name: '三人繼承後兒一、兒二贈與兒三（回復為一人）→ 繼承共有消滅，B＝0', want: { A: 0, B: 0, D: 1, best: 0 }, recs: [
    rec('100年01月01日', '買賣', '100測1', '新增', '父', 'T1'),
    rec('112年03月01日', '繼承', '112測5', '刪除', '父', '*T1'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒一', 'T2'), rec('112年03月01日', '繼承', '112測5', '新增', '兒二', 'T3'),
    rec('112年03月01日', '繼承', '112測5', '新增', '兒三', 'T4'),
    rec('113年03月01日', '贈與', '113測5', '刪除', '兒一', 'T2'), rec('113年03月01日', '贈與', '113測5', '刪除', '兒二', 'T3'),
    rec('113年03月01日', '贈與', '113測5', '修改', '兒三', 'T4')] },
  { name: '修正前甲乙，乙死亡由一子繼承 → A＝2，單一繼承人不另計 B', want: { A: 2, B: 0, D: 2, best: 2 }, recs: [
    rec('080年01月01日', '買賣', '080測1', '新增', '甲', 'T1'), rec('080年01月01日', '買賣', '080測1', '新增', '乙', 'T2', '0002'),
    rec('105年03月01日', '繼承', '105測5', '刪除', '乙', '*T2'), rec('105年03月01日', '繼承', '105測5', '新增', '乙子', 'T3')] },
  { name: '89.1.10 繼承 → 提示須調查原因發生日；無登記日期記錄 → 列出警示', want: { A: 0, B: 2, D: 2, best: 2 }, warn: ['須調查原因發生日', '沒有登記日期'], recs: [
    rec('', '買賣', '無日期件', '新增', '甲', 'T1'),
    rec('089年01月10日', '繼承', '089測3', '刪除', '甲', '*T1'),
    rec('089年01月10日', '繼承', '089測3', '新增', '子一', 'T2', '0009'), rec('089年01月10日', '繼承', '089測3', '新增', '子二', 'T3', '0010')] },
];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ offline: true });          // 斷網
  const net = [];
  await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith('file:')) return r.continue(); net.push(u); return r.abort(); });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('file://' + FILE);
  await pg.evaluate(() => { window.print = () => {}; });

  // --- 3. 版本號 ---
  const ver = await pg.evaluate(() => ({ app: APP_VERSION, shown: document.getElementById('appVer').textContent,
    hist: document.querySelector('.hist-ver').textContent }));
  check('版本號一致 ' + JSON.stringify(ver), ver.shown === 'v' + ver.app && ver.hist === 'v' + ver.app);

  // --- 4. 判定規則 ---
  for (const c of CASES) {
    await pg.fill('#src', c.recs.join('\n'));
    await pg.click('#run');
    const got = await pg.evaluate(() => {
      const t = document.getElementById('out').innerText;
      const n = (k) => { const e = document.querySelector('[data-kpi="' + k + '"]'); return e ? +e.textContent : null; };
      return { A: n('A'), B: n('B'), D: n('D'), best: n('best'), text: t };
    });
    const ok = ['A', 'B', 'D', 'best'].every(k => got[k] === c.want[k]) && (c.warn || []).every(w => got.text.includes(w))
      && got.text.includes('套繪管制提醒');
    check(c.name, ok, ok ? '' : JSON.stringify({ A: got.A, B: got.B, D: got.D, best: got.best }));
  }

  await pg.fill('#src', CASES[0].recs.join('\n').replace(/^/gm, '  '));
  await pg.click('#run');
  check('每行前有空白也能解析', await pg.evaluate(() => { const e = document.querySelector('[data-kpi="best"]'); return e && e.textContent === '3'; }));
  // 地籍圖重測：同一人前後接續，不可出現兩個同名節點
  const rs = (d, r, rc, act, n, id, sec) => rec(d, r, rc, act, n, id).replace('段小段 測試段', '段小段 ' + sec);
  await pg.fill('#src', [
    rs('056年01月30日', '買賣', '056測1', '新增', '甲', 'T1', '舊段'), rs('056年01月30日', '買賣', '056測1', '新增', '乙', 'T2', '舊段'),
    rs('095年05月01日', '地籍圖重測', '095測9', '刪除', '甲', 'T1', '舊段'), rs('095年05月01日', '地籍圖重測', '095測9', '刪除', '乙', 'T2', '舊段'),
    rs('095年05月01日', '地籍圖重測', '095測9', '新增', '甲', 'T1', '新段'), rs('095年05月01日', '地籍圖重測', '095測9', '新增', '乙', 'T2', '新段'),
    rs('100年01月31日', '分割繼承', '100測5', '刪除', '甲', '*T1', '新段'), rs('100年01月31日', '分割繼承', '100測5', '新增', '甲子', 'T3', '新段')].join('\n'));
  await pg.click('#run');
  const tr = await pg.evaluate(() => ({ nm: [...document.querySelectorAll('#ftree .node .nm')].map(e => e.textContent.replace(/[①-⑥]/g, '')),
    root: document.querySelector('.node.st-root .nm').textContent }));
  check('地籍圖重測後同一人不重複、不斷尾 ' + JSON.stringify(tr), tr.nm.filter(n => n === '甲').length === 1 && tr.nm.filter(n => n === '乙').length === 1 && /新段/.test(tr.root));
  // 實際案例匿名樣本：地籍圖重測（只有新增）、統編更正、同一頁貼兩次
  const sample = fs.readFileSync(path.join(__dirname, 'samples', '重測與統編更正_匿名.txt'), 'utf8');
  for (const dropStar of [true, false]) {
    await pg.fill('#src', sample);
    await pg.setChecked('#star', dropStar);
    await pg.click('#run');
    const sm = await pg.evaluate(() => {
      const n = (k) => +document.querySelector('[data-kpi="' + k + '"]').textContent;
      const nm = [...document.querySelectorAll('#ftree .node .nm')].map(e => e.textContent);
      const count = (x) => nm.filter(t => t.replace(/[①-⑥]/g, '') === x).length;
      return { A: n('A'), B: n('B'), D: n('D'), best: n('best'), one: count('林一'), three: count('林三'), chen: nm.find(t => t.startsWith('陳四')),
        q: document.getElementById('ftree').textContent.includes('？'), dup: /略過重複 7 筆/.test(document.getElementById('out').textContent) };
    });
    check('匿名樣本（剔除*' + (dropStar ? '勾選' : '不勾') + '）：統編更正與重測後同一人不斷尾、陳四為②、略過重複頁 ' + JSON.stringify(sm),
      sm.A === 0 && sm.B === 0 && sm.D === 7 && sm.best === 0 && sm.one === 1 && sm.three === 1 && sm.chen === '陳四②' && !sm.q && sm.dup);
  }
  await pg.setChecked('#star', true);
  check('分頁小圖示（內嵌，不需連網）', await pg.evaluate(() => /^data:image\/svg\+xml,/.test(document.querySelector('link[rel=icon]').href)));
  await pg.fill('#src', CASES[0].recs.join('\n'));
  await pg.fill('#area', 'abc'); await pg.click('#run');
  check('總面積須為正數', /總面積/.test(await pg.$eval('#out', e => e.textContent)));
  await pg.fill('#area', '');
  await pg.focus('#src'); await pg.keyboard.press('Control+Enter');
  check('Ctrl＋Enter 開始分析', await pg.evaluate(() => !!document.querySelector('[data-kpi="best"]')));
  // 列印、版本歷程、輸入檢查、清除
  await pg.click('#prt');
  await pg.click('#histBtn'); await pg.click('#histClose');
  await pg.fill('#k', '-1'); await pg.click('#run');
  check('預計宗數不得為負數', /至少|1 以上/.test(await pg.$eval('#out', e => e.textContent)));
  await pg.fill('#area', '1'); await pg.click('#clr');
  const cleared = await pg.evaluate(() => ['src', 'k', 'area'].every(id => document.getElementById(id).value === '') && document.getElementById('star').checked);
  check('清除會清掉所有欄位', cleared);

  // --- 2. 連線與錯誤 ---
  check('沒有任何對外連線', net.length === 0, net.join(' '));
  check('沒有 JS 錯誤', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails.length ? '\n失敗 ' + fails.length + ' 項' : '\n全部通過（內網可用）');
  process.exit(fails.length ? 1 : 0);
})();
