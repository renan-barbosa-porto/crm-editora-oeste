import { Fault, uuid } from './domain.mjs';

export class SupabaseIdentity {
  constructor({url,publishableKey,fetchImpl=fetch}) {
    const u=new URL(url);
    if (u.protocol!=='https:' || u.username || u.password || u.pathname!=='/' || u.search || u.hash)
      throw new Error('Trusted HTTPS Supabase origin required');
    this.url=u.origin; this.key=publishableKey; this.fetch=fetchImpl;
  }
  async call(path,token,method='GET') {
    let r;
    try { r=await this.fetch(this.url+path,{method,headers:{apikey:this.key,Authorization:'Bearer '+token,
      'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{}),
      redirect:'error',signal:AbortSignal.timeout(5000)}); }
    catch { throw new Fault(503,'identity_unavailable'); }
    if (r.status===401) throw new Fault(401,'unauthenticated');
    if (r.status===403) throw new Fault(403,'forbidden');
    if (!r.ok) throw new Fault(503,'identity_unavailable');
    try { return await r.json(); } catch { throw new Fault(503,'identity_unavailable'); }
  }
  async authenticate(token) {
    if (typeof token!=='string' || token.length>8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
      throw new Fault(401,'unauthenticated');
    // Preliminary claim checks do not establish identity. The RPC gateway validates
    // the JWT signature before the database resolves the current authorization.
    let claims;
    try { claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')); }
    catch { throw new Fault(401,'unauthenticated'); }
    const now=Math.floor(Date.now()/1000);
    if (!claims || !uuid(claims.sub) || claims.iss!==this.url+'/auth/v1' ||
        claims.aud!=='authenticated' || claims.role!=='authenticated' ||
        !uuid(claims.session_id) || !Number.isSafeInteger(claims.exp) || claims.exp<=now ||
        (claims.nbf!==undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf>now)))
      throw new Fault(401,'unauthenticated');
    const ctx=await this.call('/rest/v1/rpc/commercial_access_context',token,'POST');
    if (!ctx || ctx.userId!==claims.sub || ctx.sessionId!==claims.session_id || !uuid(ctx.orgId) ||
        !Array.isArray(ctx.roles) || !ctx.roles.length ||
        ctx.roles.some(r=>r!=='admin' && r!=='comercial')) throw new Fault(403,'forbidden');
    return {userId:ctx.userId,orgId:ctx.orgId,roles:ctx.roles,token};
  }
  async resolveConversation(ctx,conversationId) {
    if (!uuid(conversationId)) throw new Fault(400,'invalid_conversation');
    const rows=await this.call('/rest/v1/conversations?select=id,contact_id,instance_id&id=eq.'+conversationId,ctx.token);
    const c=Array.isArray(rows)&&rows[0];
    if (!c || c.id!==conversationId || !uuid(c.instance_id) || !uuid(c.contact_id)) return null;
    const permissions=await this.call('/rest/v1/user_instance_permissions?select=user_id,instance_id,organization_id&user_id=eq.'+
      ctx.userId+'&instance_id=eq.'+c.instance_id+'&organization_id=eq.'+ctx.orgId,ctx.token);
    if (!Array.isArray(permissions) || !permissions.some(p=>p.user_id===ctx.userId && p.instance_id===c.instance_id && p.organization_id===ctx.orgId)) return null;
    let current=c.contact_id;
    const seen=new Set();
    for (let i=0;i<8;i++) {
      if (!uuid(current) || seen.has(current)) return null;
      seen.add(current);
      const contacts=await this.call('/rest/v1/whatsapp_contacts?select=id,instance_id,merged_into,is_canonical&id=eq.'+current,ctx.token);
      const contact=Array.isArray(contacts)&&contacts[0];
      if (!contact || contact.id!==current || contact.instance_id!==c.instance_id) return null;
      if (!contact.merged_into) return contact.is_canonical===true ? {contactId:current,conversationId} : null;
      current=contact.merged_into;
    }
    return null;
  }
  async verifyConversation(ctx,contactId,conversationId) {
    if (!conversationId) return false; // Manual contact binding requires a separate verified resolver.
    const result=await this.resolveConversation(ctx,conversationId);
    return result?.contactId===contactId;
  }
}
