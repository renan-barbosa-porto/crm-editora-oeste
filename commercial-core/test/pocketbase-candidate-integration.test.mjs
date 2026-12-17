import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';

// Uses PocketBase 0.36.0 downloaded by the existing offline CI workflow.
// Only loopback, synthetic data, and empty temporary SQLite. Does not contact Supabase.
const binary=process.env.PB_BINARY;
test('Goja native prototype mounts in PocketBase 0.36 and fails closed by default',
  {skip:!binary,timeout:45000},async()=>{
    const dir=await mkdtemp(join(tmpdir(),'commercial-goja-probe-'));
    const migrations=join(dir,'migrations'),hooks=join(dir,'hooks');
    await Promise.all([mkdir(migrations),mkdir(hooks)]);
    let child=null, serviceLog='';
    try {
      await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),
        join(migrations,'001_commercial_schema.js'));
      await cp(new URL('../bench/pocketbase-candidate.pb.js',import.meta.url),
        join(hooks,'commercial.pb.js'));
      const flags=['--dir='+join(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+hooks,'--automigrate=false','--dev=false'];
      execFileSync(binary,['migrate','up',...flags],{stdio:'pipe',timeout:10000});
      const s=createServer();
      s.listen(0,'127.0.0.1');await once(s,'listening');
      const port=s.address().port;await new Promise(resolve=>s.close(resolve));
      child=spawn(binary,['serve','--http=127.0.0.1:'+port,...flags],{
        stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH||'/usr/bin:/bin',HOME:dir}});
      for(const s of [child.stdout,child.stderr]) s.on('data',chunk=>{serviceLog=(serviceLog+chunk.toString('utf8')).slice(-4000);});
      const origin='http://127.0.0.1:'+port,route='/api/commercial-prototype/v1/categories';
      let ready=false;
      for(let i=0;i<90;i++) {
        if(child.exitCode!==null) throw new Error('PocketBase exited before readiness');
        try {const h=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(300)});if(h.ok){ready=true;break;}}catch{}
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      assert.ok(ready,'PocketBase should become ready');
      let r=await fetch(origin+route,{signal:AbortSignal.timeout(2000)});
      assert.equal(r.status,401,'anonymous user must be refused; '+(await r.text()).slice(0,350)+'; runtime='+serviceLog.slice(-1300));
      r=await fetch(origin+route,{headers:{Authorization:'Bearer x.y.z'},signal:AbortSignal.timeout(2000)});
      assert.equal(r.status,503,'missing trusted Supabase config must fail closed');
      r=await fetch(origin+route,{method:'POST',signal:AbortSignal.timeout(2000)});
      assert.equal(r.status,401,'catalog write route must deny anonymous requests');
    } finally {
      if(child && child.exitCode===null) {
        child.kill('SIGTERM');
        await Promise.race([once(child,'exit'),new Promise(resolve=>setTimeout(resolve,1200))]);
        if(child.exitCode===null) child.kill('SIGKILL');
      }
      await rm(dir,{recursive:true,force:true});
    }
  });
