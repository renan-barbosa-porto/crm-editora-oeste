import { uuid } from './domain.mjs';
import { Fault } from './domain.mjs';

const unavailable=()=>new Fault(503,'storage_unavailable');
export function createPocketTokenProvider({baseUrl,collectionId,credentials,fetchImpl=fetch,
  now=Date.now, refreshMarginMs=60000,timeoutMs=5000}={}) {
  const u=new URL(baseUrl);
  if(u.protocol!=='https:' || u.origin!==baseUrl || !collectionId || typeof credentials!=='function' ||
     !Number.isSafeInteger(refreshMarginMs) || refreshMarginMs<0 ||
     !Number.isSafeInteger(timeoutMs) || timeoutMs<1) throw new Error('Invalid token provider configuration');
  const entries=new Map();
  function state(org) {
    if(!uuid(org)) throw unavailable();
    if(!entries.has(org)) {
      if(entries.size>=1024) throw unavailable();
      entries.set(org,{generation:0});
    }
    return entries.get(org);
  }
  function invalidate(org) {
    const s=state(org); s.generation++; s.cached=null; s.pending=null;
  }
  async function token(org) {
    const s=state(org);
    if(s.cached && s.cached.exp-now()>refreshMarginMs) return s.cached.token;
    if(s.pending) return s.pending;
    const generation=s.generation;
    const pending=(async()=>{
      try {
        // credentials is a server-only secret lookup. A rotation invalidates the cache first.
        let lookupTimer;
        let c;
        try {
          c=await Promise.race([credentials(org),new Promise((_,reject)=>{
            lookupTimer=setTimeout(()=>reject(unavailable()),timeoutMs);
          })]);
        } finally { clearTimeout(lookupTimer); }
        if(!c || c.organizationId!==org || typeof c.identity!=='string' ||
           typeof c.password!=='string' || !c.password || !c.identity || !c.recordId || typeof c.recordId!=='string') throw unavailable();
        const r=await fetchImpl(u.origin+'/api/collections/commercial_services/auth-with-password',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(timeoutMs),
          headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:c.identity,password:c.password})});
        if(!r.ok) throw unavailable();
        const a=await r.json(), rec=a.record;
        if(!rec || rec.id!==c.recordId || rec.collectionId!==collectionId ||
            rec.organization_id!==org || rec.verified!==true ||
            typeof a.token!=='string' || a.token.length>8192 ||
            !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(a.token)) throw unavailable();
        const claims=JSON.parse(Buffer.from(a.token.split('.')[1],'base64url').toString('utf8'));
        const exp=claims.exp*1000;
        if(claims.collectionId!==collectionId || claims.id!==c.recordId ||
           !Number.isSafeInteger(claims.exp) || exp-now()<=refreshMarginMs ||
           generation!==s.generation) throw unavailable();
        s.cached={token:a.token,exp};
        return a.token;
      } catch { throw unavailable(); }
    })();
    s.pending=pending;
    try { return await pending; }
    finally { if(s.pending===pending) s.pending=null; }
  }
  return Object.assign(token,{invalidate});
}
