// Records phone-portrait gameplay video (webm) that replays the solver plan to a win.
// Usage: node record.mjs  (dist/client served on 8775; Playwright from local disk)
// Plan: node --experimental-strip-types tools/demo-solver.ts 2026-12-07 48 docs/submission/demo-events.json > docs/submission/demo-plan.json
import {chromium} from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import fs from 'fs';
import {pinDate, startPlan, readResult, events} from './demo-driver.mjs';
const out=new URL('.',import.meta.url).pathname;
const URL_GAME='http://localhost:8775/game.html';
const b=await chromium.launch();
let ok=false;
for(let attempt=1;attempt<=3&&!ok;attempt++){
  const ctx=await b.newContext({viewport:{width:390,height:844},recordVideo:{dir:out+'vid',size:{width:390,height:844}}});
  await pinDate(ctx);
  const p=await ctx.newPage();
  const t0=Date.now();
  await p.goto(URL_GAME);await p.locator('#start-btn:enabled').waitFor();
  await p.waitForTimeout(2000);                                   // start card
  const info=await startPlan(p);                                  // tap Siege, then replay the plan
  await p.getByText('You took the throne!').or(p.getByText('Knocked out')).or(p.getByText('The champion holds'))
    .first().waitFor({state:'visible',timeout:60000});
  await p.waitForTimeout(3000);                                   // hold on the result card
  const r=await readResult(p);
  const secs=(Date.now()-t0)/1000;
  ok=r.title==='You took the throne!'&&r.score===events.score;
  console.log(`attempt ${attempt}: "${r.title}" score ${r.score} (solver ${events.score}, ghost ${events.ghostScore}) `+
    `~${secs.toFixed(1)}s, tap lateness max ${Math.max(...r.late)}ms, cols x ${info.xs}`);
  const v=p.video();await ctx.close();
  if(ok)await v.saveAs(out+'throne-of-chains-demo.webm');
  fs.rmSync(out+'vid',{recursive:true,force:true});
}
await b.close();
if(!ok){console.error('client diverged from the solver on every attempt');process.exit(1);}
