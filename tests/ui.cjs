const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const app = pathToFileURL(path.join(root, 'site/index.html')).href;
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined, headless:true});
  try {
    const ctx = await browser.newContext({offline:true, viewport:{width:1440,height:900}, acceptDownloads:true});
    const page = await ctx.newPage();
    const errors=[], requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) requests.push(r.url());});
    await page.goto(app);
    await page.evaluate(()=>document.fonts.ready);
    const data = await page.evaluate(()=>window.COUNTERCURRENT);
    assert.equal(await page.locator('#rows tr').count(), data.assets.length);
    await page.screenshot({path:path.join(root,'docs/explorer.png')});
    for(const days of [1,7,28]) {
      await page.locator('[data-days="'+days+'"]').click();
      for(const a of data.assets) {
        await page.selectOption('#asset',a.symbol);
        const n=a.prices.length-1;
        const measured=(a.prices[n]/data.sol[n])/(a.prices[n-days]/data.sol[n-days])-1;
        const shown=await page.locator('#relative').innerText();
        if(a.prices[n-days]==null){assert.equal(shown,'—');continue;}
        assert.ok(Math.abs(Number(shown.replace('−','-').replace('%','')) - measured*100)<=.051, a.symbol+' '+days);
      }
    }
    await page.goto(app+'?asset=HNT&days=7');
    assert.equal(await page.locator('#asset').inputValue(),'HNT');
    await page.locator('#plot').focus();await page.keyboard.press('ArrowRight');assert.ok(await page.locator('#tip').isVisible());
    await page.keyboard.press('Escape');assert.ok(await page.locator('#tip').isHidden());
    await page.getByRole('link',{name:'Asset table'}).click();
    await page.locator('#rows').scrollIntoViewIfNeeded();
    await page.waitForTimeout(650);
    await page.screenshot({path:path.join(root,'docs/cross-section.png')});
    const pending=page.waitForEvent('download');await page.locator('#download').click();const file=await pending;
    const csv=await fs.readFile(await file.path(),'utf8');
    assert.equal(csv.trim().split(/\r?\n/).length,data.assets.length+1);
    assert.ok(csv.includes('token_in_sol_return'));assert.ok(csv.includes('api.coingecko.com'));
    await page.getByRole('button',{name:'Inspect Helium'}).click();
    assert.equal(await page.locator('#asset').inputValue(),'HNT');
    assert.match(await page.locator('#pool-link').getAttribute('href'),/geckoterminal.com\/solana\/pools\//);
    await page.locator('#methods').click();assert.ok(await page.locator('dialog').isVisible());
    await page.screenshot({path:path.join(root,'docs/methodology.png')});
    await page.keyboard.press('Escape');assert.ok(await page.locator('dialog').isHidden());
    await page.setViewportSize({width:390,height:844});await page.goto(app);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.selectOption('#asset','RAY');await page.locator('[data-days="1"]').click();
    assert.equal(await page.locator('#asset').inputValue(),'RAY');
    assert.equal(errors.length,0,errors.join('\n'));assert.equal(requests.length,0,requests.join('\n'));
    console.log(data.assets.length+' assets × 3 windows, CSV, source, deep links, chart keys, dialog, mobile width, and offline checks passed.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
