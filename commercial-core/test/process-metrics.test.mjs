import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {procTree,sampleTree} from '../bench/process-metrics.mjs';
function process(root,pid,ppid,rss){const dir=join(root,String(pid));mkdirSync(dir);writeFileSync(join(dir,'status'),`Name:\ttest\nPPid:\t${ppid}\nVmRSS:\t${rss} kB\n`);}
test('sums root and descendants but never unrelated processes',()=>{
 const root=mkdtempSync(join(tmpdir(),'bench-proc-'));
 try {process(root,10,1,1024);process(root,20,10,2048);process(root,30,20,3072);process(root,40,1,100000);assert.deepEqual(procTree(10,root),{pids:[10,20,30],rssMiB:6,processCount:3});}finally{rmSync(root,{recursive:true,force:true});}
});
test('rejects invalid process IDs or sampling intervals',async()=>{
 assert.throws(()=>procTree(0));await assert.rejects(sampleTree(1,10,1));
});
