import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';

// Synthetic SQLite + files fixture. Native PocketBase restore remains a destination gate.
test('encrypted synthetic snapshot restores SQLite and file checksums',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'commercial-restore-'));
  const py=(code,...args)=>execFileSync('python3',['-c',code,...args],{cwd:dir,encoding:'utf8'}).trim();
  try {
    py(`import sqlite3, pathlib, tarfile
c=sqlite3.connect('live.db')
c.execute('pragma journal_mode=wal')
c.execute('create table quotes(id integer primary key, total integer)')
c.execute('insert into quotes values(1,12345)')
c.commit()
d=sqlite3.connect('snapshot.db')
c.backup(d)
d.close()
c.close()
pathlib.Path('attachment.txt').write_text('synthetic attachment')
with tarfile.open('snapshot.tar','w') as t:
 t.add('snapshot.db')
 t.add('attachment.txt')
`);
    const key=randomBytes(32),iv=randomBytes(12),plain=await readFile(join(dir,'snapshot.tar'));
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
    await writeFile(join(dir,'external.enc'),Buffer.concat([iv,cipher.getAuthTag(),encrypted]));
    const blob=await readFile(join(dir,'external.enc'));
    const decipher=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12));
    decipher.setAuthTag(blob.subarray(12,28));
    const restored=Buffer.concat([decipher.update(blob.subarray(28)),decipher.final()]);
    assert.equal(createHash('sha256').update(restored).digest('hex'),createHash('sha256').update(plain).digest('hex'));
    await writeFile(join(dir,'restore.tar'),restored);
    const result=py(`import sqlite3,tarfile,pathlib,json
pathlib.Path('restored').mkdir()
with tarfile.open('restore.tar') as t:
 for name in ['snapshot.db','attachment.txt']:
  pathlib.Path('restored',name).write_bytes(t.extractfile(name).read())
c=sqlite3.connect('file:restored/snapshot.db?mode=ro',uri=True)
print(json.dumps([c.execute('pragma integrity_check').fetchone()[0],c.execute('select total from quotes where id=1').fetchone()[0],pathlib.Path('restored/attachment.txt').read_text()]))
c.close()
`);
    assert.deepEqual(JSON.parse(result),['ok',12345,'synthetic attachment']);
    const bad=createDecipheriv('aes-256-gcm',key,blob.subarray(0,12));
    bad.setAuthTag(Buffer.alloc(16)); bad.update(blob.subarray(28)); assert.throws(()=>bad.final());
  } finally { await rm(dir,{recursive:true,force:true}); }
});
