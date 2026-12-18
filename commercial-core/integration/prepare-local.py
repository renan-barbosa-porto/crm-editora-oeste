#!/usr/bin/env python3
"""Prepare pinned Linux x86_64 test binaries in a caller-selected temporary directory."""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile

root = pathlib.Path(sys.argv[1]).resolve()
root.mkdir(parents=True, exist_ok=True)
if sys.platform != 'linux':
    raise SystemExit('Linux x86_64 required')
subprocess.run(['npm','install','--prefix',str(root),'--no-save','--ignore-scripts',
                '@embedded-postgres/linux-x64@17.6.0-beta.15','pg@8.16.3'],check=True)
pgpkg = root/'node_modules/@embedded-postgres/linux-x64'
subprocess.run(['node','scripts/hydrate-symlinks.js'],cwd=pgpkg,check=True)
hashes = {
 'auth':'10f9358f4e71cace2026e8e0fc4e869319543c668c76945c00c72b1a165c99fc',
 'postgrest':'e62299f98f67938f754291340b2fc07b69685546e6017b455ef3e776daef45ee',
 'pocketbase':'a8e116f6f63c20b168f4a3c0b2724c176dfa5f960478d475fda405068828cc0c',
}
def digest(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()
def get(url, headers=None):
    return urllib.request.urlopen(urllib.request.Request(url,headers=headers or {}),timeout=120)
def image_binary(repo,tag,name):
    out=root/name
    if out.exists() and digest(out)==hashes[name]: return
    with get('https://auth.docker.io/token?service=registry.docker.io&scope=repository:'+repo+':pull') as r:
        token=json.load(r)['token']
    headers={'Authorization':'Bearer '+token,'Accept':', '.join([
      'application/vnd.oci.image.index.v1+json','application/vnd.docker.distribution.manifest.list.v2+json',
      'application/vnd.oci.image.manifest.v1+json','application/vnd.docker.distribution.manifest.v2+json'])}
    base='https://registry-1.docker.io/v2/'+repo
    with get(base+'/manifests/'+tag,headers) as r: manifest=json.load(r)
    if 'manifests' in manifest:
        d=next(m['digest'] for m in manifest['manifests'] if m.get('platform',{}).get('os')=='linux'
               and m.get('platform',{}).get('architecture')=='amd64')
        with get(base+'/manifests/'+d,headers) as r: manifest=json.load(r)
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        layer=pathlib.Path(tmp)/'layer.tar'
        for item in manifest['layers']:
            with get(base+'/blobs/'+item['digest'],{'Authorization':'Bearer '+token}) as r, open(layer,'wb') as f:
                for chunk in iter(lambda:r.read(1024*1024),b''): f.write(chunk)
            if digest(layer)!=item['digest'].split(':')[1]: raise RuntimeError('Layer digest mismatch')
            with tarfile.open(layer) as t:
                for member in t:
                    if member.isfile() and pathlib.PurePosixPath(member.name).name==name:
                        with t.extractfile(member) as src,open(out,'wb') as dst:
                            for chunk in iter(lambda:src.read(1024*1024),b''): dst.write(chunk)
                        out.chmod(0o755)
            layer.unlink()
    if not out.exists() or digest(out)!=hashes[name]: raise RuntimeError(name+' digest mismatch')
image_binary('supabase/gotrue','v2.199.0','auth')
image_binary('postgrest/postgrest','v14.18','postgrest')
pb=root/'pocketbase'
if not pb.exists() or digest(pb)!=hashes['pocketbase']:
    archive=root/'pb.zip'
    subprocess.run(['curl','--fail','--location','--silent','--show-error','-o',str(archive),
      'https://github.com/pocketbase/pocketbase/releases/download/v0.36.0/pocketbase_0.36.0_linux_amd64.zip'],check=True)
    if digest(archive)!='8a49425c867c62b9327c2f132a4229aba22fbd2f380578ae860264aaea1307de':
        raise RuntimeError('PocketBase archive digest mismatch')
    with zipfile.ZipFile(archive) as z: pb.write_bytes(z.read('pocketbase'))
    pb.chmod(0o755)
if digest(pb)!=hashes['pocketbase']: raise RuntimeError('PocketBase digest mismatch')
print('Local tools ready in',root)
