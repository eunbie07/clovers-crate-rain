// Devpost screenshots (2x) from the solver plan run. Usage: node capture.mjs  (dist/client served on 8775)
// The page clock is faked and paused (page.clock), so taps and shots land on exact game ms and match the solver run.
import {chromium} from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import {DAY, startPlan, readResult, events} from './demo-driver.mjs';
const out=new URL('.',import.meta.url).pathname;
const BASE='http://localhost:8775/';
const b=await chromium.launch();
const mk=async(w,h,path)=>{const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2});
  const p=await ctx.newPage();const T0=Date.parse(`${DAY}T12:00:00Z`);await p.clock.install({time:T0});
  await p.goto(BASE+path);await p.clock.pauseAt(T0+60000);                      // freeze; only runFor moves time
  await p.clock.runFor(1500);return p;};
/** Runs the faked clock up to game time t (game time 0 = the start click). */
let runT=0;const upTo=async(p,t)=>{await p.clock.runFor(t-runT);runT=t;};
const ev=events.moments;
const chainT=ev.find(m=>m.type==='pop'&&m.step===4).t+200;             // "4 CHAIN!" fully popped in
const atk=ev.filter(m=>m.type==='attackIncoming').find(m=>{             // a volley that sits >= 500 ms before a smash
  const next=ev.find(n=>n.t>m.t&&(n.type==='stonesBlocked'||n.type==='stonesLand'));return next&&next.t-m.t>=500;});
const atkT=atk.t+350;

let p=await mk(390,844,'game.html');await p.locator('#start-btn:enabled').waitFor();
await p.screenshot({path:out+'01-start-card.png'});
await startPlan(p);runT=0;
await upTo(p,chainT);await p.screenshot({path:out+'02-chain.png'});
await upTo(p,atkT);await p.screenshot({path:out+'03-incoming-boulders.png'});
await upTo(p,45000+1000+800);await p.getByText('You took the throne!').waitFor({state:'visible',timeout:5000});
await p.screenshot({path:out+'04-result-card.png'});
console.log('phone run',await readResult(p),`chain@${chainT} incoming@${atkT}`);

p=await mk(400,320,'splash.html');await p.screenshot({path:out+'05-feed-card.png'});

p=await mk(1280,720,'game.html');await p.locator('#start-btn:enabled').waitFor();
await startPlan(p);runT=0;await upTo(p,atkT);await p.screenshot({path:out+'06-desktop.png'});
await b.close();
