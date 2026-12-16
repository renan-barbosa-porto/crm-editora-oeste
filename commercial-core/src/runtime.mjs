import {createCommercialHandler} from './index.mjs';
import {createCommercialServer} from './http-adapter.mjs';
import {createPocketTokenProvider} from './pocket-token-provider.mjs';

// Composition only. The deployment owns binding, secret injection and shutdown.
export function createCommercialRuntime({supabaseUrl,publishableKey,pocketUrl,
  serviceCollectionId,credentials,origins,readiness,fetchImpl=fetch,limits={}}) {
  const token=createPocketTokenProvider({baseUrl:pocketUrl,collectionId:serviceCollectionId,credentials,fetchImpl});
  const handler=createCommercialHandler({supabaseUrl,publishableKey,pocketUrl,
    serviceCollectionId,serviceToken:token,fetchImpl});
  const server=createCommercialServer({...limits,handler,origins,readiness});
  return {server,invalidateOrganization:token.invalidate};
}
