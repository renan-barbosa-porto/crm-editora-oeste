// C.2.6 — EXPERIMENTAL READ-ONLY PocketBase JSVM route.
// Requires PocketBase 0.36.0 validation in isolated test. DO NOT DEPLOY.
// No commercial write operations are implemented. Do not expose the PocketBase
// admin console or /api/collections through a public gateway.
(function () {
  function deny(e, code) { return e.json(code, {error:code===401?'unauthenticated':code===403?'forbidden':'identity_unavailable'}); }
  function uuid(v) { return typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
  function authenticatedContext(e) {
    const authorization=String(e.request.header.get('Authorization')||'');
    if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization) || authorization.length>8200) return {error:401};
    const origin=$os.getenv('COMMERCIAL_SUPABASE_ORIGIN');
    const key=$os.getenv('COMMERCIAL_SUPABASE_PUBLISHABLE_KEY');
    if(!origin || !/^https:\/\/[A-Za-z0-9.-]+(?::443)?$/.test(origin) || !key) return {error:503};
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

  // Proves a server-side, per-request Supabase decision and org filtering for
  // *one read-only catalog list*. It is not equivalent to the BFF core.
  routerAdd('GET','/api/commercial-prototype/v1/categories',function(e) {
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
      const payload=record.get('payload');
      // JSVM JSON field may be raw bytes. The safe proof response includes
      // only IDs. Domain payload processing is a separate security task.
      return {id:record.id};
    });
    return e.json(200,{items:items,page:page,limit:limit});
  }, $apis.bodyLimit(0));
})();
