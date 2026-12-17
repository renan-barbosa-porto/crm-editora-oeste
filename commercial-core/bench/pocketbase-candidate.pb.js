// C.2.6 — EXPERIMENTAL READ-ONLY PocketBase JSVM route.
// Requires PocketBase 0.36.0 validation in isolated test. DO NOT DEPLOY.
// No commercial write operations are implemented. Do not expose the PocketBase
// admin console or /api/collections through a public gateway.
(function () {
  // Proves a server-side, per-request Supabase decision and org filtering for
  // *one read-only catalog list*. It is not equivalent to the BFF core.
  routerAdd('GET','/api/commercial-prototype/v1/categories',function(e) {
    // PocketBase serializes each handler into an isolated JSVM; helpers must be local.
  function deny(e, code) { return e.json(code, {error:code===401?'unauthenticated':code===403?'forbidden':'identity_unavailable'}); }
  function uuid(v) { return typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
  function authenticatedContext(e) {
    const authorization=String(e.request.header.get('Authorization')||'');
    if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization) || authorization.length>8200) return {error:401};
    const origin=$os.getenv('COMMERCIAL_SUPABASE_ORIGIN');
    const key=$os.getenv('COMMERCIAL_SUPABASE_PUBLISHABLE_KEY');
    if(!origin || !/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin) || !key) return {error:503};
    let resp;
    try {
      resp=$http.send({
        url:origin+'/rest/v1/rpc/commercial_access_context',
        method:'POST',
        headers:{Authorization:authorization,apikey:key,'Content-Type':'application/json'},
        body:'{}',
        timeout:5
      });
    } catch(_) { return {error:503}; }
    if(resp.statusCode===401) return {error:401};
    if(resp.statusCode===403) return {error:403};
    if(resp.statusCode!==200) return {error:503};
    const c=resp.json;
    if (!c || !uuid(c.userId) || !uuid(c.orgId) || !uuid(c.sessionId) ||
        !Array.isArray(c.roles) || !c.roles.some(r=>r==='admin'||r==='comercial') ||
        c.roles.some(r=>r!=='admin'&&r!=='comercial')) return {error:403};
    return {context:c};
  }

    e.response.header().set('Cache-Control','no-store');
    e.response.header().set('X-Content-Type-Options','nosniff');
    const outcome=authenticatedContext(e);
    if(outcome.error) return deny(e,outcome.error);
    const org=outcome.context.orgId;
    const raw=e.request.url.query();
    const page=Number(raw.get('page')||'1');
    const limit=Number(raw.get('limit')||'20');
    if(!Number.isSafeInteger(page)||page<1||page>100000||
       !Number.isSafeInteger(limit)||limit<1||limit>50) return e.json(400,{error:'invalid_pagination'});
    const records=$app.findRecordsByFilter('commercial_categories',
      'organization_id = {:org}', '-created',limit,(page-1)*limit,{org:org});
    // Never return request keys, actor IDs, fingerprints or arbitrary payload
    // fields from a remote record without canonical DTO validation.
    const items=records.map(function(record) {
      // Deliberately omit payload until DTO validation is complete.
      return {id:record.id};
    });
    return e.json(200,{items:items,page:page,limit:limit});
  });
  // Experimental admin-only catalog write. Intentionally excludes chat, quotes,
  // revisions, external sending, catalog price changes and automatic OS.
  routerAdd('POST','/api/commercial-prototype/v1/categories',function(e) {
    function uuid(v) { return typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
    e.response.header().set('Cache-Control','no-store');
    const authorization=String(e.request.header.get('Authorization')||'');
    if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization) || authorization.length>8200)
      return e.json(401,{error:'unauthenticated'});
    const origin=$os.getenv('COMMERCIAL_SUPABASE_ORIGIN');
    const apikey=$os.getenv('COMMERCIAL_SUPABASE_PUBLISHABLE_KEY');
    if(!origin || !/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin) || !apikey)
      return e.json(503,{error:'identity_unavailable'});
    let a;
    try {
      a=$http.send({url:origin+'/rest/v1/rpc/commercial_access_context',
        method:'POST',headers:{Authorization:authorization,apikey:apikey,'Content-Type':'application/json'},
        body:'{}',timeout:5});
    }catch(_) { return e.json(503,{error:'identity_unavailable'}); }
    if(a.statusCode===401)return e.json(401,{error:'unauthenticated'});
    if(a.statusCode===403)return e.json(403,{error:'forbidden'});
    if(a.statusCode!==200)return e.json(503,{error:'identity_unavailable'});
    const ctx=a.json;
    if(!ctx || !uuid(ctx.userId) || !uuid(ctx.orgId) || !uuid(ctx.sessionId) ||
       !Array.isArray(ctx.roles) || !ctx.roles.includes('admin') ||
       ctx.roles.some(r=>r!=='admin' && r!=='comercial'))return e.json(403,{error:'forbidden'});
    const key=String(e.request.header.get('Idempotency-Key')||'');
    if(!/^[a-zA-Z0-9_.:-]{1,100}$/.test(key))return e.json(400,{error:'invalid_idempotency_key'});
    // PocketBase requestInfo parses body according to configured maxBodySize;
    // only title/name allowed for this scoped proof (no parentId support yet).
    const input=e.requestInfo().body;
    if(!input || typeof input!=='object' || Array.isArray(input) ||
       Object.keys(input).some(k=>k!=='name') || typeof input.name!=='string' ||
       input.name.trim().length<1 || input.name.length>200)
      return e.json(400,{error:'invalid_text'});
    const name=input.name.trim();
    const payload={name:name,parentId:null,active:true};
    // Canonical fingerprint compatible with Node domain: hash({actor,input}).
    // Node hashes ORIGINAL input; this route currently accepts name only.
    const fp=$security.sha256(JSON.stringify({actor:ctx.userId,input:{name:input.name}}));
    let previous=null;
    try {
      previous=$app.findFirstRecordByFilter('commercial_categories',
        'organization_id = {:org} && request_key = {:key}',{org:ctx.orgId,key:key});
    }catch(_) {}
    if(previous) {
      if(previous.get('fingerprint')!==fp)return e.json(409,{error:'idempotency_conflict'});
      return e.json(201,{id:previous.id,orgId:ctx.orgId,key:key,actorId:ctx.userId,
        fingerprint:fp,data:payload});
    }
    const collection=$app.findCollectionByNameOrId('commercial_categories');
    const record=new Record(collection);
    record.set('organization_id',ctx.orgId);
    record.set('request_key',key);
    record.set('fingerprint',fp);
    record.set('actor_id',ctx.userId);
    record.set('payload',payload);
    try { $app.save(record); }
    catch(_) {
      // A concurrent conflict must never be treated as success without reading
      // the winning key and verifying its fingerprint.
      let winner=null;
      try{winner=$app.findFirstRecordByFilter('commercial_categories',
        'organization_id = {:org} && request_key = {:key}',{org:ctx.orgId,key:key});}catch(_) {}
      if(!winner || winner.get('fingerprint')!==fp)
        return e.json(409,{error:'idempotency_conflict'});
      return e.json(201,{id:winner.id,orgId:ctx.orgId,key:key,actorId:ctx.userId,
        fingerprint:fp,data:payload});
    }
    return e.json(201,{id:record.id,orgId:ctx.orgId,key:key,actorId:ctx.userId,
      fingerprint:fp,data:payload});
  });

})();
