import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer as https} from 'node:https';
import {createServer as http} from 'node:http';
import {createServer as tcp} from 'node:net';
import {mkdtemp,mkdir,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {spawn,execFileSync} from 'node:child_process';

const binary=process.env.PB_COMMERCE_BINARY;
test('C2.9 Comercial runner rejects redirects before forwarding credentials',
  {skip:!binary,timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'c29-redirect-'));
  let pb,source,sink,sourceCalls=0,sinkCalls=0;
  try{
    const crt=join(dir,'cert.pem'),key=join(dir,'key.pem');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-keyout',key,'-out',crt,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
    sink=http((req,res)=>{sinkCalls++;res.writeHead(200).end('null');});
    sink.listen(0,'127.0.0.1');await once(sink,'listening');
    source=https({key:await readFile(key),cert:await readFile(crt)},(req,res)=>{
      sourceCalls++;
      assert.equal(req.headers.authorization,'Bearer aaa.bbb.ccc');
      res.writeHead(307,{Location:'http://127.0.0.1:'+sink.address().port+'/capture'}).end();
    });
    source.listen(0,'127.0.0.1');await once(source,'listening');
    const hooks=join(dir,'hooks');await mkdir(hooks);
    for(const name of ['commercial.pb.js','commercial-lib.js'])
      await cp(new URL('../goja/'+name,import.meta.url),join(hooks,name));
    const s=tcp();s.listen(0,'127.0.0.1');await once(s,'listening');
    const port=s.address().port;await new Promise(r=>s.close(r));
    pb=spawn(binary,['serve','--http=127.0.0.1:'+port,'--dir='+join(dir,'data'),
      '--hooksDir='+hooks,'--automigrate=false'],{stdio:'ignore',env:{...process.env,
      SSL_CERT_FILE:crt,COMMERCIAL_SUPABASE_ORIGIN:'https://127.0.0.1:'+source.address().port,
      COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic-test-key'}});
    const base='http://127.0.0.1:'+port;
    let ready=false;
    for(let i=0;i<100;i++){
      try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch{}
      await new Promise(r=>setTimeout(r,100));
    }
    assert.ok(ready);
    const r=await fetch(base+'/api/commercial/v1/categories',{headers:{Authorization:'Bearer aaa.bbb.ccc'}});
    assert.equal(r.status,503);
    assert.equal(sourceCalls,1);assert.equal(sinkCalls,0);
    // A stock binary lacks the trusted runner marker and must fail closed.
    if(process.env.PB_BINARY && process.env.PB_BINARY!==binary){
      pb.kill('SIGTERM');await once(pb,'exit');
      pb=spawn(process.env.PB_BINARY,['serve','--http=127.0.0.1:'+port,
        '--dir='+join(dir,'stock-data'),'--hooksDir='+hooks,'--automigrate=false'],
        {stdio:'ignore',env:{...process.env,SSL_CERT_FILE:crt,
          COMMERCIAL_SUPABASE_ORIGIN:'https://127.0.0.1:'+source.address().port,
          COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic-test-key'}});
      let stockReady=false;
      for(let i=0;i<100;i++){
        try{if((await fetch(base+'/api/health')).ok){stockReady=true;break;}}catch{}
        await new Promise(r=>setTimeout(r,100));
      }
      assert.ok(stockReady);
      const denied=await fetch(base+'/api/commercial/v1/categories',{headers:{Authorization:'Bearer aaa.bbb.ccc'}});
      assert.equal(denied.status,503);assert.equal(sourceCalls,1);assert.equal(sinkCalls,0);
    }
  }finally{
    if(pb&&pb.exitCode===null){pb.kill('SIGTERM');await Promise.race([once(pb,'exit'),new Promise(r=>setTimeout(r,1000))]);if(pb.exitCode===null)pb.kill('SIGKILL');}
    if(source)await new Promise(r=>source.close(r));
    if(sink)await new Promise(r=>sink.close(r));
    await rm(dir,{recursive:true,force:true});
  }
});
