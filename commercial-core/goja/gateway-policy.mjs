// Node reference for the canonical runner contract. No listener or deployment.
import {readFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(new URL('../pocketbase-runner/ingress_contract.json',import.meta.url),'utf8'));
const routes=spec.routes.map(r=>({...r,re:new RegExp(r.pattern)}));
const displayHeader=name=>name.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join('-');
const allowedHeaderDisplay=spec.headers.map(displayHeader).join(', ');
export function allowedCommercialRoute(method,raw) {
  if(typeof raw!=='string'||!raw.startsWith('/')||/[%\\#\r\n\t ]/.test(raw)||raw.includes('//')||raw.includes('..'))return false;
  const parts=raw.split('?');
  if(parts.length>2)return false;
  const route=routes.find(r=>r.methods.includes(method)&&r.re.test(parts[0]));
  if(!route)return false;
  if(parts.length===1)return true;
  if(method!=='GET'||!route.pagination)return false;
  if(parts[1]==='')return true;
  const seen=new Set();
  for(const segment of parts[1].split('&')){
    const pair=segment.split('=');
    if(pair.length!==2)return false;
    const [key,value]=pair,max=spec.pagination[key];
    if(!Object.hasOwn(spec.pagination,key)||seen.has(key)||!/^\\d+$/.test(value))return false;
    const n=Number(value);
    if(!Number.isSafeInteger(n)||n<1||n>max)return false;
    seen.add(key);
  }
  return true;
}
export function createCommercialGatewayGuard(origins) {
  if(!Array.isArray(origins)||!origins.length)throw new Error('Exact HTTPS origins required');
  const allowed=new Set(origins.map(value=>{
    let u;try{u=new URL(value);}catch{throw new Error('Exact HTTPS origin required');}
    if(u.protocol!=='https:'||u.origin!==value||u.username||u.password)throw new Error('Exact HTTPS origin required');
    return value;
  }));
  const permittedHeaders=new Set(spec.headers);
  return ({method,raw,origin,requestedMethod,requestedHeaders=''})=>{
    const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
    if(origin!==undefined&&!allowed.has(origin))return {status:403,forward:false,headers};
    if(origin)headers['Access-Control-Allow-Origin']=origin;
    if(method==='OPTIONS'){
      const names=String(requestedHeaders).split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
      headers.Vary='Origin, Access-Control-Request-Method, Access-Control-Request-Headers';
      if(!origin||!allowedCommercialRoute(requestedMethod,raw)||names.some(x=>!permittedHeaders.has(x)))
        return {status:403,forward:false,headers};
      headers['Access-Control-Allow-Methods']=requestedMethod;
      headers['Access-Control-Allow-Headers']=allowedHeaderDisplay;
      return {status:204,forward:false,headers};
    }
    if(!allowedCommercialRoute(method,raw))return {status:404,forward:false,headers};
    return {status:200,forward:true,headers};
  };
}
