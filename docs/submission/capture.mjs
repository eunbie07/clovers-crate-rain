// Devpost screenshots (2x). Usage: node capture.mjs  (needs servers on 8791 and 8765; Playwright from local disk)
import {chromium} from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
const out=new URL('.',import.meta.url).pathname;
const b=await chromium.launch();
const mk=async(w,h,url)=>{const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:2});await p.goto(url);await p.waitForTimeout(1200);return p;};
const colX=(w,c)=>w<500?13+30+c*60.7:null;
async function play(p,W,shots){ // shots: {afterTap:n -> name}
  await p.locator('button').first().click();await p.waitForTimeout(1000);
  const tap=async c=>{const x=colX(390,c);await p.mouse.move(x,300);await p.mouse.down();await p.mouse.up();};
  await tap(5);await p.waitForTimeout(400);if(shots.chain)await p.screenshot({path:out+shots.chain});
  for(let i=1;i<=40;i++){await tap([0,2,4,1,3,5][(i-1)%6]);await p.waitForTimeout(700);
    if(i===4&&shots.incoming)await p.screenshot({path:out+shots.incoming});
    if(await p.getByText('Play again').first().isVisible())break;}
  await p.waitForTimeout(600);if(shots.result)await p.screenshot({path:out+shots.result});
}
let p=await mk(390,844,'http://localhost:8791/');
await p.screenshot({path:out+'01-start-card.png'});
await play(p,390,{chain:'02-chain.png',incoming:'03-incoming-boulders.png',result:'04-result-card.png'});
p=await mk(400,320,'http://localhost:8765/splash.html');await p.screenshot({path:out+'05-feed-card.png'});
p=await mk(1280,720,'http://localhost:8791/');
await p.locator('button').first().click();await p.waitForTimeout(1000);
const dx=640;for(let i=0;i<5;i++){await p.mouse.move(dx+(i%3)*60,300);await p.mouse.down();await p.mouse.up();await p.waitForTimeout(600);}
await p.screenshot({path:out+'06-desktop.png'});
await b.close();
