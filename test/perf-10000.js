// 10,000-marble load: logic cost and headless render cost. SwiftShader software graphics: frame rates are not device numbers.
const pw=require('/opt/node-tools/node_modules/playwright-core');const fs=require('fs');
(async()=>{const b=await pw.chromium.launch({executablePath:'/tmp/chromium',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:390,height:844}});const e=[];p.on('pageerror',x=>e.push(x.message));
await p.goto('file:///mnt/project-files/marble-rush/v6/dist/marble-rush-v6.html');await p.waitForTimeout(2500);if(process.env.QUALITY)await p.evaluate(q=>document.querySelector('#optQuality [data-v="'+q+'"]').click(),process.env.QUALITY);
const fps=ms=>p.evaluate(ms=>new Promise(r=>{let n=0;const t0=performance.now();(function f(){n++;if(performance.now()-t0<ms)requestAnimationFrame(f);else r(+(n/((performance.now()-t0)/1000)).toFixed(2));})();}),ms);
const R={note:'Headless Chromium, SwiftShader software WebGL, 4-core cloud VM. Not a phone or GPU.'};
R.idle300={fps:await fps(3000),info:await p.evaluate(()=>window.__marbleRush.R3.info())};
// pay 10,000 then run the whole payout in game time, timing the game logic alone
R.payout10000=await p.evaluate(()=>{const M=window.__marbleRush;M.advance(6);M.payTest(10000);M.setPaySpeed('skip');
 const t0=performance.now();let gs=0,bad=0,maxMs=0;while(gs<900){const a=performance.now();const c=M.advance(0.5);maxMs=Math.max(maxMs,performance.now()-a);gs+=0.5;if(!c.ok)bad++;if(!c.hop&&c.owed===0&&c.chuteFlights===0&&!c.swap)break;}
 const c=M.census();return {gameSeconds:gs,logicMsPerGameSecond:+((performance.now()-t0)/gs).toFixed(1),worstHalfSecondMs:+maxMs.toFixed(1),violations:bad,after:{total:c.total,tray:c.tray,full:c.full,baskets:c.baskets.length,ok:c.ok}};});
await p.waitForTimeout(4000);await p.evaluate(()=>window.__marbleRush.R3.ext.settle());await p.waitForTimeout(6000);
R.idle10300={fps:await fps(3000),info:await p.evaluate(()=>window.__marbleRush.R3.info())};
await p.evaluate(()=>{window.__marbleRush.setBasketView(true);window.__marbleRush.R3.setView('baskets',true);});await p.waitForTimeout(8000);
R.basketView10300={fps:await fps(3000),info:await p.evaluate(()=>window.__marbleRush.R3.info())};
R.errors=e;fs.writeFileSync('/mnt/project-files/marble-rush/v6/test/results/perf-10000.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R));
try{await p.screenshot({path:'/mnt/project-files/marble-rush/v6/docs/screenshots/s3-10000-baskets-instanced.png',timeout:120000});}catch(x){console.log('screenshot timed out');}await b.close()})();
