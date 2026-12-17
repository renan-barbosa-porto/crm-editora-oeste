// COMERCIAL C.2.6 — offline-only microbenchmark for two equivalent local API candidates.
// No credentials, remote addresses, productive databases or outbound requests permitted.
// Usage: node bench/measure.mjs --url http://127.0.0.1:PORT --label baseline [--pid PID]
// Optional (synthetic local login): --token a.b.c --conversation UUID.
// Benchmarks read-only list requests by default. A future candidate must use this same runner.
import { readFileSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

export function localTarget(input) {
  const url=new URL(input);
  if (url.protocol!=='http:' || !['127.0.0.1','[::1]','localhost'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || url.pathname!=='/')
    throw new Error('Benchmark only accepts an HTTP loopback origin');
  return url.origin;
}
export function percentile(sorted,p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(sorted.length*p)-1))];
}
export function stats(samples) {
  if (!samples.length) return {count:0};
  const sorted=[...samples].sort((a,b)=>a-b);
  return {count:samples.length,p50Ms:+percentile(sorted,.50).toFixed(2),
    p95Ms:+percentile(sorted,.95).toFixed(2),maxMs:+sorted.at(-1).toFixed(2)};
}
export function rssMiB(pid) {
  if (!Number.isSafeInteger(pid) || pid<=0) return null;
  try {
    const status=readFileSync('/proc/'+pid+'/status','utf8');
    const match=/^VmRSS:\s+(\d+) kB$/m.exec(status);
    return match?+(Number(match[1])/1024).toFixed(2):null;
  } catch { return null; }
}
function args(input) {
  const pairs={};
  for (let i=0;i<input.length;i+=2) {
    if (!input[i].startsWith('--') || !input[i+1]) throw new Error('Expected --key value pairs');
    const name=input[i].slice(2);
    if (!['url','label','pid','token','iterations','parallel','conversation'].includes(name) || Object.hasOwn(pairs,name))
      throw new Error('Unknown/duplicate option');
    pairs[name]=input[i+1];
  }
  const origin=localTarget(pairs.url||'');
  const label=(pairs.label||'local').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40);
  const iterations=Number(pairs.iterations||30),parallel=Number(pairs.parallel||1);
  if (!Number.isSafeInteger(iterations) || iterations<1 || iterations>300 ||
      ![1,3,5].includes(parallel)) throw new Error('Invalid workload');
  const pid=pairs.pid?Number(pairs.pid):null;
  if (pid!==null && (!Number.isSafeInteger(pid) || pid<=0)) throw new Error('Invalid PID');
  if(pairs.conversation && !/^[0-9a-f-]{36}$/i.test(pairs.conversation)) throw new Error('Invalid test conversation');
  return {origin,label,iterations,parallel,pid,token:pairs.token||null,conversation:pairs.conversation||null};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function measure(options,request=fetch) {
  const samples=[],httpStatus={},measurements=[],errors=[];
  const endpoint='/api/commercial/v1/categories?page=1&limit=20';
  const headers=options.token?{Authorization:'Bearer '+options.token}:{};
  const attempt=async()=>{
    const start=performance.now();
    let status='network_error';
    try {
      const r=await request(options.origin+endpoint,{
        method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(8000)
      });
      status=String(r.status);
      await r.arrayBuffer();
    } catch { errors.push('request_failed'); }
    samples.push(performance.now()-start);
    httpStatus[status]=(httpStatus[status]||0)+1;
    const rss=rssMiB(options.pid);
    if(rss!==null) measurements.push(rss);
  };
  // Establish warmed steady state; do not issue any writes.
  for(let i=0;i<3;i++) await attempt();
  const warmupCount=samples.length;
  samples.length=0;errors.length=0;measurements.length=0;
  for (const key of Object.keys(httpStatus)) delete httpStatus[key];
  const idle=[];
  for(let i=0;i<4;i++){const m=rssMiB(options.pid);if(m!==null)idle.push(m);await sleep(150);}
  const started=performance.now();
  for(let i=0;i<options.iterations;i+=options.parallel){
    await Promise.all(Array.from({length:Math.min(options.parallel,options.iterations-i)},attempt));
  }
  const elapsed=performance.now()-started;
  return {type:'commercial_offline_comparative_benchmark_v1',label:options.label,
    target:'loopback-only',request:'GET /api/commercial/v1/categories?page=1&limit=20',
    workload:{iterations:options.iterations,parallel:options.parallel,warmupCount},
    metrics:{...stats(samples),elapsedMs:+elapsed.toFixed(2),
      throughputRps:+(samples.length/(elapsed/1000)).toFixed(2),
      idleRssMiB:idle.length?Math.max(...idle):null,
      observedRssMiB:measurements.length?Math.max(...measurements):null,
      httpStatus,failedRequests:errors.length},
    interpretation:'Client-observed latency; RSS samples only one PID, not container or total stack; repeat under the same hardware/workload. A 401/403 is not a successful business-path benchmark.',
    security:'No write operations, no raw tokens in output; synthetic test endpoints only'};
}
if(process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href) {
  try {
    const options=args(process.argv.slice(2));
    if(!options.token) throw new Error('Synthetic test token required; no unauthenticated benchmark');
    const result=await measure(options);
    console.log(JSON.stringify(result,null,2));
    if(Object.keys(result.metrics.httpStatus).some(code=>code!=='200')) process.exitCode=2;
  } catch (error) {
    console.error('Offline benchmark rejected:',error.message);
    process.exitCode=1;
  }
}
