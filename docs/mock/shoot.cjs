// 見本HTMLをスマホ幅(390px)でスクリーンショットにする
const puppeteer = require('puppeteer-core'); const fs = require('fs'); const path = require('path');
(async () => {
  const outDir = process.argv[2]; const dir = __dirname;
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: 'new', args: ['--no-sandbox'] });
  const names = fs.readdirSync(dir).filter((f) => /^mock-\d+.*\.html$/.test(f)).sort();
  for (const f of names) {
    const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await p.goto('file://' + path.join(dir, f)); await new Promise((r) => setTimeout(r, 300));
    const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewport({ width: 390, height: Math.max(h, 844), deviceScaleFactor: 2 });
    const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    await p.screenshot({ path: path.join(outDir, f.replace('.html', '.png')), fullPage: true });
    console.log(f, ov ? 'OVERFLOW' : 'ok'); await p.close();
  }
  await b.close();
})();
