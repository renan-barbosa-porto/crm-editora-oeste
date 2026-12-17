import test from 'node:test';
import assert from 'node:assert/strict';
import {localTarget,percentile,stats,measure,rssMiB} from '../bench/measure.mjs';

test('offline benchmark accepts loopback and rejects any remote/private target',()=>{
  assert.equal(localTarget('http://127.0.0.1:1234/'),'http://127.0.0.1:1234');
  assert.equal(localTarget('http://localhost:1234/'),'http://localhost:1234');
  for(const invalid of ['https://localhost:1234/','http://192.168.1.4:1234/',
    'http://10.0.0.1:1234/','http://example.com/','http://127.0.0.1:1234/auth',
    'http://user:pass@127.0.0.1:1234/','http://127.0.0.1:1234/?x=1',
    'http://127.0.0.1.evil.example/']) {
    assert.throws(()=>localTarget(invalid),/Benchmark only accepts/);
  }
});
test('percentiles use sorted nearest-rank and empty inputs stay explicit',()=>{
  assert.equal(percentile([10,20,30,40,50],.5),30);
  assert.equal(percentile([10,20,30,40,50],.95),50);
  assert.equal(percentile([],.5),null);
  assert.equal(stats([]).count,0);
  assert.equal(stats([10,20,30,40,50]).p95Ms,50);
  assert.equal(rssMiB(null),null);
});
test('benchmark reads only paginated synthetic local endpoint, never writes',async()=>{
  let calls=0;
  const result=await measure({origin:'http://127.0.0.1:3999',label:'synthetic',
    iterations:5,parallel:3,pid:null,token:'test.synthetic.jwt'},async(url,options)=>{
    calls++;
    assert.equal(url,'http://127.0.0.1:3999/api/commercial/v1/categories?page=1&limit=20');
    assert.equal(options.method,'GET');
    assert.equal(options.headers.Authorization,'Bearer test.synthetic.jwt');
    return new Response(JSON.stringify({items:[]}),{status:200});
  });
  assert.equal(calls,8);
  assert.equal(result.metrics.httpStatus['200'],5);
  assert.equal(result.metrics.failedRequests,0);
  assert.equal(result.metrics.count,5);
  assert.equal(result.workload.parallel,3);
  assert.doesNotMatch(JSON.stringify(result),/test\.synthetic\.jwt/);
});
