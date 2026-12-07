// Records phone-portrait gameplay video (webm). Usage: node record.mjs  (server on 8791; Playwright from local disk)
import {chromium} from '/Users/a311/Documents/ChatGPT/dev/node_modules/playwright/index.mjs';
import fs from 'fs';
const out=new URL('.',import.meta.url).pathname;
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:390,height:844},recordVideo:{dir:out+'vid',size:{width:390,height:844}}});
const p=await ctx.newPage();
await p.goto('http://localhost:8791/');await p.waitForTimeout(2000);
await p.locator('button').first().click();await p.waitForTimeout(1200);
const tap=async c=>{await p.mouse.move(43+c*60.7,300);await p.mouse.down();await p.mouse.up();};
await tap(5);await p.waitForTimeout(1500);              // hint drop -> 3-chain
for(let i=0;i<60;i++){await tap([0,2,4,1,3,5][i%6]);await p.waitForTimeout(700);
  if(await p.getByText('Play again').first().isVisible())break;}
await p.waitForTimeout(3000);                            // linger on result card
const v=p.video();await ctx.close();await v.saveAs(out+'throne-of-chains-demo.webm');
fs.rmSync(out+'vid',{recursive:true,force:true});await b.close();
