import { Fault } from './domain.mjs';

const collections=Object.freeze({categories:'commercial_categories',items:'commercial_items',
  templates:'commercial_templates',opportunities:'commercial_opportunities',
  quotes:'commercial_quotes',revisions:'commercial_revisions'});
const unpack=r=>r && ({id:r.id,orgId:r.organization_id,key:r.request_key,
  naturalKey:r.natural_key||'',fingerprint:r.fingerprint,actorId:r.actor_id,data:r.payload});
const literal=v=>JSON.stringify(v);

// token(orgId) supplies a dedicated non-superuser identity scoped to that organization.
export class PocketRepository {
  constructor({baseUrl,token,serviceCollectionId,fetchImpl=fetch}) {
    const u=new URL(baseUrl);
    if (u.protocol!=='https:' || u.username || u.password || u.search || u.hash || u.pathname!=='/')
      throw new Error('PocketBase requires a trusted HTTPS origin');
    if (typeof serviceCollectionId!=='string' || !serviceCollectionId || typeof token!=='function')
      throw new Error('Dedicated service collection configuration required');
    this.base=u.origin; this.token=token; this.serviceCollectionId=serviceCollectionId; this.fetch=fetchImpl;
  }
  async request(kind,org,method,path,body) {
    if (!Object.hasOwn(collections,kind)) throw new Fault(400,'invalid_kind');
    const token=await this.token(org);
    // Reject accidental superuser credentials. PocketBase still verifies the signature.
    let claims;
    try { claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')); }
    catch { throw new Fault(503,'storage_unavailable'); }
    if (claims.collectionId!==this.serviceCollectionId || !claims.id ||
        !Number.isSafeInteger(claims.exp) || claims.exp<=Date.now()/1000)
      throw new Fault(503,'storage_unavailable');
    let res;
    try {
      res=await this.fetch(this.base+'/api/collections/'+collections[kind]+'/records'+path,{
        method,redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{Authorization:token,'Content-Type':'application/json'},
        ...(body?{body:JSON.stringify(body)}:{})
      });
    } catch { throw new Fault(503,'storage_unavailable'); }
    if (res.status===404) return null;
    if (res.status===400 && method==='POST') {
      // Only a confirmed duplicate is treated as a conflict by the domain after re-reading the key.
      throw new Fault(409,'storage_rejected');
    }
    if (!res.ok) throw new Fault(503,'storage_unavailable');
    try { return await res.json(); } catch { throw new Fault(503,'storage_unavailable'); }
  }
  async query(kind,org,filter,page=1,limit=20) {
    const q=new URLSearchParams({filter,page:String(page),perPage:String(limit),sort:'-created,id'});
    return this.request(kind,org,'GET','?'+q);
  }
  async get(kind,org,id) {
    const r=await this.query(kind,org,'organization_id = '+literal(org)+' && id = '+literal(id),1,1);
    const row=unpack(r?.items?.[0]); return row?.orgId===org && row.id===id ? row:null;
  }
  async byKey(kind,org,key) {
    const r=await this.query(kind,org,'organization_id = '+literal(org)+' && request_key = '+literal(key),1,1);
    const row=unpack(r?.items?.[0]); return row?.orgId===org && row.key===key ? row:null;
  }
  async insert(kind,r) {
    const result=await this.request(kind,r.orgId,'POST','',{organization_id:r.orgId,request_key:r.key,
      natural_key:r.naturalKey,fingerprint:r.fingerprint,actor_id:r.actorId,payload:r.data});
    if (!result || result.organization_id!==r.orgId) throw new Fault(503,'storage_unavailable');
    return unpack(result);
  }
  async list(kind,org,page,limit) {
    const r=await this.query(kind,org,'organization_id = '+literal(org),page,limit);
    return (r?.items||[]).map(unpack).filter(x=>x.orgId===org);
  }
}
