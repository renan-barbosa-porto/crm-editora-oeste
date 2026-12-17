// Linux only. Collects descendants of a benchmark process. No network access.
import {readFileSync,readdirSync} from 'node:fs';
export function procTree(rootPid,proc='/proc') {
 if (!Number.isSafeInteger(rootPid)||rootPid<=0) throw new Error('Invalid root PID');
 const entries=[];
 for(const name of readdirSync(proc)) {
  if(!/^\d+$/.test(name))continue;
  try {
   const status=readFileSync(`${proc}/${name}/status`,'utf8');
   const ppid=Number(/^PPid:\s+(\d+)$/m.exec(status)?.[1]);
   const rssKb=Number(/^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1]||0);
   if(!Number.isInteger(ppid))continue;
   entries.push({pid:Number(name),ppid,rssKb});
  }catch{}
 }
 const ids=new Set([rootPid]);
 for(let repeat=true;repeat;){repeat=false;for(const e of entries){if(ids.has(e.ppid)&&!ids.has(e.pid)){ids.add(e.pid);repeat=true;}}}
 const members=entries.filter(e=>ids.has(e.pid));
 return {pids:members.map(e=>e.pid).sort((a,b)=>a-b),rssMiB:+(members.reduce((n,e)=>n+e.rssKb,0)/1024).toFixed(2),processCount:members.length};
}
export async function sampleTree(pid,durationMs=1000,intervalMs=100) {
 if(!Number.isInteger(durationMs)||durationMs<100||durationMs>120000||
    !Number.isInteger(intervalMs)||intervalMs<20||intervalMs>durationMs) throw new Error('Invalid sampling period');
 const samples=[];const start=Date.now();
 while(Date.now()-start<durationMs){samples.push({...procTree(pid),tMs:Date.now()-start});await new Promise(r=>setTimeout(r,intervalMs));}
 return {samples,peakRssMiB:Math.max(0,...samples.map(x=>x.rssMiB)),note:'Summed VmRSS across descendants (shared pages may be double-counted); not cgroup memory.current or unique PSS'};
}
