// Isolated Node BFF benchmark process. Never bind a public address.
// Receives only synthetic test settings over IPC; exits with parent.
import {createCommercialServer} from '../src/http-adapter.mjs';
import {commercialHandler} from '../src/handler.mjs';
import {SupabaseIdentity} from '../src/identity.mjs';
import {Commercial} from '../src/domain.mjs';
import {PocketRepository} from '../src/pocketbase.mjs';
import {localTarget} from './measure.mjs';
let server;
process.on('disconnect',()=>{server?.close();process.exit(0);});
process.on('message',async cfg=>{
 try{
  if(server || !cfg || cfg.kind!=='synthetic_start')throw new Error('invalid_config');
  const origin=localTarget(cfg.pocketOrigin);
  if(!Number.isInteger(cfg.port)||cfg.port<1024||cfg.port>65535||
   typeof cfg.token!=='string'||!/^([A-Za-z0-9_-]+\.){2}[A-Za-z0-9_-]+$/.test(cfg.token)||
   typeof cfg.serviceToken!=='string'||typeof cfg.serviceCollectionId!=='string')throw new Error('invalid_config');
  const identity=new SupabaseIdentity({url:'https://synthetic.example.test',publishableKey:'synthetic-public-key',
   fetchImpl:async (url,opts)=>{
    if(cfg.authorityOrigin) {
     const a=new URL(cfg.authorityOrigin);
     if(a.protocol!=='https:'||a.hostname!=='127.0.0.1'||!a.port||a.origin!==cfg.authorityOrigin||
        String(url)!=='https://synthetic.example.test/rest/v1/rpc/commercial_access_context'||
        opts?.headers?.Authorization!=='Bearer '+cfg.token)
       throw new Error('untrusted_identity_request');
     return fetch(cfg.authorityOrigin+'/rest/v1/rpc/commercial_access_context',opts);
    }
    if(String(url)!=='https://synthetic.example.test/rest/v1/rpc/commercial_access_context'||
       opts?.headers?.Authorization!=='Bearer '+cfg.token)throw new Error('untrusted_identity_request');
    return Response.json({userId:cfg.user,orgId:cfg.org,sessionId:cfg.session,roles:['comercial']});
   }});
  const repository=new PocketRepository({baseUrl:'https://pocketbase.synthetic.test',
   serviceCollectionId:cfg.serviceCollectionId,token:async()=>cfg.serviceToken,
   fetchImpl:(url,opts)=>{
    if(!String(url).startsWith('https://pocketbase.synthetic.test/api/collections/'))
     throw new Error('untrusted_storage_request');
    return fetch(origin+String(url).slice('https://pocketbase.synthetic.test'.length),opts);
   }});
  const commercial=new Commercial(repository);
  server=createCommercialServer({handler:commercialHandler({identity,commercial}),origins:[],maxConcurrent:10});
  server.once('error',()=>{process.send?.({kind:'error'});process.exitCode=1;});
  server.listen(cfg.port,'127.0.0.1',()=>process.send?.({kind:'ready'}));
 }catch{process.send?.({kind:'error'});process.exitCode=1;}
});
