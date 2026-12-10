// Checks the restart vote (one No cancels, everyone agreeing deals fresh, 30s timeout).
// Needs a server started with CRAZY_DEBUG=1:   node scripts/restart.mjs [screenshotDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const B=process.env.BASE ?? 'http://localhost:3001', S=process.argv[2] ?? 'restart-shots';
(await import('node:fs')).mkdirSync(S,{recursive:true});
const br = await chromium.launch(); const errors=[]; const ok=(n,c)=>console.log((c?'PASS':'FAIL')+'  '+n);
const mk=async n=>{const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});const p=await c.newPage();p.on('pageerror',e=>errors.push(n+': '+e.message));p.on('dialog',d=>d.accept());return p;};
const [A,Bp,C]=[await mk('A'),await mk('B'),await mk('C')];
await A.goto(B); await A.getByLabel('Your name').fill('Natnael'); await A.getByRole('button',{name:'Create a game'}).click();
await A.locator('.code-tiles').waitFor(); const code=(await A.locator('.code-tiles').innerText()).replace(/\s/g,'');
for (const [p,n] of [[Bp,'Yeabsira'],[C,'Abel']]) { await p.goto(`${B}/?room=${code}`); await p.getByLabel('Your name').fill(n); await p.getByRole('button',{name:/Join room/}).click(); await p.locator('.code-tiles').waitFor(); }
await A.getByRole('button',{name:/Deal cards/}).click(); for (const p of [A,Bp,C]) await p.locator('.hand-card').first().waitFor();
const v=p=>p.evaluate(()=>window.__crazyView); const W=ms=>A.waitForTimeout(ms);
const handIds=async p=>(await v(p)).you.hand.map(c=>c.id).sort().join();
// put a card down so it's mid-game
await A.evaluate(()=>window.__crazyRig({hands:[['9S','4S','KS','5H','2C','QD'],['3S','8H','QS','2D','6C','7D'],['6D','7C','10H','JS','AH','3D']],top:'4H',turn:0})); await W(300);
const handA=await handIds(A);

// 1) Abel says no
await A.getByRole('button',{name:'Restart'}).click(); await W(400);
ok('others see the vote bar', await Bp.locator('.vote-bar').count()===1 && await C.locator('.vote-bar').count()===1);
ok('vote bar text: '+JSON.stringify((await Bp.locator('.vote-bar').innerText()).replace(/\n/g,' | ')), /Natnael wants to restart/.test(await Bp.locator('.vote-bar').innerText()));
await Bp.screenshot({path:`${S}/1-vote-asked.png`});
await Bp.getByRole('button',{name:'Agree'}).click(); await W(300);
ok('after one agrees: '+JSON.stringify((await A.locator('.vote-text span').innerText())), /2\/3 agree/.test(await A.locator('.vote-text span').innerText()));
await A.screenshot({path:`${S}/2-waiting.png`});
await C.getByRole('button',{name:'No'}).click(); await W(400);
const t1=await A.locator('.room-toast').innerText().catch(()=>'');
ok('one "No" cancels it: '+JSON.stringify(t1), /Abel said no/.test(t1) && await A.locator('.vote-bar').count()===0);
await A.screenshot({path:`${S}/3-cancelled.png`});
ok('game kept going with the same cards', (await handIds(A))===handA);

// 2) everyone agrees
await W(2700);
await Bp.getByRole('button',{name:'Restart'}).click(); await W(300);
await A.getByRole('button',{name:'Agree'}).click(); await W(200);
await C.getByRole('button',{name:'Agree'}).click(); await W(700);
const va=await v(A);
ok('everyone agreed → fresh deal (empty table, new cards)', va.discardCount===0 && (await handIds(A))!==handA);
const counts=(await Promise.all([A,Bp,C].map(v))).map(x=>x.you.hand.length).sort().join(',');
ok('fresh hands are 6/6/7: '+counts, counts==='6,6,7');
await A.screenshot({path:`${S}/4-new-deal.png`});

// 3) nobody answers → times out
await A.getByRole('button',{name:'Restart'}).click(); await W(31_000);
ok('unanswered vote times out after 30s', await A.locator('.vote-bar').count()===0);
console.log(errors.length?errors.join('\n'):'no page errors'); await br.close();
