import {Commercial} from './domain.mjs';
import {SupabaseIdentity} from './identity.mjs';
import {PocketRepository} from './pocketbase.mjs';
import {commercialHandler} from './handler.mjs';

// Composition only. Importing this module starts no server and performs no network calls.
export function createCommercialHandler({supabaseUrl,publishableKey,resolveGrants,isSessionActive,pocketUrl,serviceToken,serviceCollectionId,fetchImpl=fetch}) {
  if (typeof serviceToken!=='function' || !publishableKey) throw new Error('Server configuration required');
  const identity=new SupabaseIdentity({url:supabaseUrl,publishableKey,resolveGrants,isSessionActive,fetchImpl});
  const repo=new PocketRepository({baseUrl:pocketUrl,token:serviceToken,serviceCollectionId,fetchImpl});
  const commercial=new Commercial(repo,{verifyConversation:(...args)=>identity.verifyConversation(...args)});
  return commercialHandler({identity,commercial});
}
