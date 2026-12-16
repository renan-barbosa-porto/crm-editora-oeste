import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer,request} from 'node:https';
import {once} from 'node:events';

test('private TLS verifies CA and hostname on loopback',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'commercial-tls-'));
  const p=n=>join(dir,n);
  const ssl=(...args)=>execFileSync('openssl',args,{stdio:'pipe',cwd:dir});
  let server;
  try {
    ssl('req','-x509','-newkey','rsa:2048','-nodes','-keyout','ca.key','-out','ca.crt','-days','1','-subj','/CN=Commercial Test CA','-addext','basicConstraints=critical,CA:TRUE');
    ssl('req','-new','-newkey','rsa:2048','-nodes','-keyout','server.key','-out','server.csr','-subj','/CN=pb.commercial.internal');
    await writeFile(p('extensions'),'subjectAltName=DNS:pb.commercial.internal\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n');
    ssl('x509','-req','-in','server.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-out','server.crt','-days','1','-extfile','extensions');
    const ca=await readFile(p('ca.crt'));
    server=createServer({key:await readFile(p('server.key')),cert:await readFile(p('server.crt'))},(_,res)=>res.end('ok'));
    server.listen(0,'127.0.0.1'); await once(server,'listening');
    const get=opts=>new Promise((resolve,reject)=>{
      const r=request({hostname:'127.0.0.1',port:server.address().port,servername:'pb.commercial.internal',
        rejectUnauthorized:true,...opts},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
      r.on('error',reject);r.end();
    });
    assert.equal(await get({ca}),200);
    await assert.rejects(get({}));
    await assert.rejects(get({ca,servername:'wrong.internal'}),e=>e.code==='ERR_TLS_CERT_ALTNAME_INVALID');
  } finally {
    if(server) await new Promise(r=>server.close(r));
    await rm(dir,{recursive:true,force:true});
  }
});
