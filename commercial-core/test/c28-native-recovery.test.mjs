import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

const binary=process.env.PB_BINARY;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
  const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function ready(base){
  for(let n=0;n<120;n++){
    try{if((await fetch(base+'/api/health',{signal:AbortSignal.timeout(400)})).ok)return;}catch{}
    await sleep(100);
  }
  throw Error('PocketBase unavailable');
}
test('C2.8 native ZIP copied outside source and restored into a second disposable instance',
  {skip:!binary,timeout:60000},async()=>{
  const root=await mkdtemp(join(tmpdir(),'commercial-c28-backup-'));
  const groups=[];
  try{
    const migrations=join(root,'migrations');await mkdir(migrations);
    await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
    await cp(new URL('../goja/002_lock_native_api.js',import.meta.url),join(migrations,'002_lock_native_api.js'));
    const email='test@example.test',password='synthetic-disposable-password-123';
    async function start(name){
      const dir=join(root,name),port=await freePort(),base='http://127.0.0.1:'+port;
      const flags=['--dir='+dir,'--migrationsDir='+migrations,'--automigrate=false'];
      execFileSync(binary,['migrate','up',...flags],{stdio:'pipe'});
      execFileSync(binary,['superuser','create',email,password,...flags],{stdio:'pipe'});
      const child=spawn(binary,['serve','--http=127.0.0.1:'+port,...flags],{detached:true,stdio:'ignore'});
      groups.push(child.pid);await ready(base);
      return {base,dir};
    }
    async function login(base){
      const r=await fetch(base+'/api/collections/_superusers/auth-with-password',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:email,password})});
      assert.equal(r.status,200,await r.clone().text());return (await r.json()).token;
    }
    async function api(base,token,path,body){
      return fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:token,
        ...(body===undefined?{}:{'Content-Type':'application/json'})},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
    }
    const a=await start('source'),token=await login(a.base);
    const r=await api(a.base,token,'/api/collections/commercial_categories/records',{
      organization_id:'11111111-1111-4111-8111-111111111111',actor_id:'22222222-2222-4222-8222-222222222222',
      request_key:'backup-test',fingerprint:'a'.repeat(64),payload:{name:'Synthetic backup'}});
    assert.equal(r.status,200,await r.clone().text());const record=await r.json();
    const backup=await api(a.base,token,'/api/backups',{name:'commercial_c28.zip'});
    assert.equal(backup.status,204,await backup.clone().text());
    const ft=await api(a.base,token,'/api/files/token',{});
    assert.equal(ft.status,200,await ft.clone().text());
    const fileToken=(await ft.json()).token;
    const download=await fetch(a.base+'/api/backups/commercial_c28.zip?token='+encodeURIComponent(fileToken));
    assert.equal(download.status,200,await download.clone().text());
    const bytes=Buffer.from(await download.arrayBuffer());
    assert.equal(bytes.subarray(0,2).toString(),'PK');
    // Separate directory represents the external destination for this disposable exercise.
    const external=join(root,'external');await mkdir(external);
    const {writeFile}=await import('node:fs/promises');
    const encryptionKey=randomBytes(32),iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',encryptionKey,iv);
    const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]);
    await writeFile(join(external,'commercial_c28.zip.enc'),Buffer.concat([iv,cipher.getAuthTag(),ciphertext]),{mode:0o600});
    const archive=await readFile(join(external,'commercial_c28.zip.enc'));
    const decrypt=data=>{
      const decipher=createDecipheriv('aes-256-gcm',encryptionKey,data.subarray(0,12));
      decipher.setAuthTag(data.subarray(12,28));
      return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]);
    };
    const saved=decrypt(archive);
    const tampered=Buffer.from(archive);tampered[tampered.length-1]^=1;
    assert.throws(()=>decrypt(tampered));
    const digest=b=>createHash('sha256').update(b).digest('hex');
    assert.equal(digest(saved),digest(bytes));
    const b=await start('restored'),bt=await login(b.base);
    const form=new FormData();form.append('file',new Blob([saved],{type:'application/zip'}),'commercial_c28.zip');
    const upload=await fetch(b.base+'/api/backups/upload',{method:'POST',headers:{Authorization:bt},body:form});
    assert.equal(upload.status,204,await upload.clone().text());
    const started=Date.now(),restore=await api(b.base,bt,'/api/backups/commercial_c28.zip/restore',{});
    assert.equal(restore.status,204,await restore.clone().text());
    // Restore restarts the process. Wait until the original record is readable again.
    let found=false;
    for(let n=0;n<120;n++){
      try{
        const check=await api(b.base,token,'/api/collections/commercial_categories/records/'+record.id);
        if(check.ok){const data=await check.json();assert.equal(data.payload.name,'Synthetic backup');found=true;break;}
      }catch{}
      await sleep(100);
    }
    assert.ok(found,'restored record not found');
    console.log('COMMERCIAL_C28_NATIVE '+JSON.stringify({bytes:bytes.length,sha256:digest(bytes),restoreMs:Date.now()-started}));
  }finally{
    for(const pid of groups){try{process.kill(-pid,'SIGTERM');}catch{}}
    await sleep(250);await rm(root,{recursive:true,force:true});
  }
});
