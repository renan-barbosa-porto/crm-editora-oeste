#!/usr/bin/env python3
"""C2.26: disposable PocketBase schema reconstruction and stopped-DB backup restore.
Only synthetic data, local temp dirs, no VPS, no production secrets.
"""
import hashlib
import os
import shutil
import sqlite3
import subprocess
import tempfile
from pathlib import Path

binary=Path(os.environ["PB_GUARDED_BINARY"]).resolve(strict=True)
root=Path(__file__).resolve().parents[1]
migration_files=[
    root/"pocketbase/001_commercial_schema.js",
    root/"goja/002_lock_native_api.js",
]
collection_names=["commercial_"+x for x in ("categories","items","templates","opportunities","quotes","revisions")]
def verify(path):
    conn=sqlite3.connect(path)
    try:
        integrity=conn.execute("PRAGMA integrity_check").fetchone()[0]
        assert integrity=="ok",integrity
        tables={x[0] for x in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert set(collection_names+["commercial_services"]).issubset(tables)
        return conn, tables
    except:
        conn.close()
        raise
def dbhash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def migrate(folder,migrations):
    cmd=[str(binary),"migrate","up","--dir="+str(folder),
        "--migrationsDir="+str(migrations),"--automigrate=false"]
    subprocess.run(cmd,check=True,capture_output=True,timeout=25,env={
        "PATH":os.environ.get("PATH","/usr/bin:/bin"),
        "HOME":str(folder.parent),"TZ":"UTC"
    })

with tempfile.TemporaryDirectory(prefix="commercial-c226-") as tmp:
    tmp=Path(tmp)
    migrations=tmp/"migrations"
    migrations.mkdir()
    for f in migration_files:shutil.copy2(f,migrations/f.name)
    original=tmp/"original"
    original.mkdir()
    migrate(original,migrations)
    db=original/"data.db"
    assert db.is_file(),"PocketBase data.db absent"
    conn,tables=verify(db)
    # The fixture is intentionally database-local, not application-supplied.
    # It exercises persistence of user data, not business-layer validation.
    columns=[x[1] for x in conn.execute("PRAGMA table_info(commercial_categories)")]
    fixed=dict(
        id="c226synthetic01",organization_id="11111111-1111-4111-8111-111111111111",
        request_key="c226-check",natural_key="",fingerprint="a"*64,
        actor_id="22222222-2222-4222-8222-222222222222",
        payload='{"name":"C226 synthetic only","active":true}',
    )
    insert={k:v for k,v in fixed.items() if k in columns}
    if "created" in columns:insert["created"]="2026-01-01 00:00:00.000Z"
    if "updated" in columns:insert["updated"]="2026-01-01 00:00:00.000Z"
    names=list(insert)
    conn.execute("INSERT INTO commercial_categories ("+",".join(names)+") VALUES ("+",".join("?" for _ in names)+")",list(insert.values()))
    conn.commit()
    # SQLite online backup gives a consistent copy; the DB is not written after this.
    backup=tmp/"backup.sqlite"
    with sqlite3.connect(backup) as dst:conn.backup(dst)
    conn.close()
    backup_digest=dbhash(backup)
    restored=tmp/"restored"
    restored.mkdir()
    shutil.copy2(backup,restored/"data.db")
    assert dbhash(restored/"data.db")==backup_digest
    migrate(restored,migrations)
    restored_conn,_=verify(restored/"data.db")
    n=restored_conn.execute("SELECT count(*) FROM commercial_categories WHERE request_key='c226-check'").fetchone()[0]
    assert n==1,f"Restored synthetic fixture count: {n}"
    restored_conn.close()
    # Independently reconstruct an empty database from the same versioned migrations.
    rebuilt=tmp/"rebuilt"
    rebuilt.mkdir()
    migrate(rebuilt,migrations)
    rebuilt_conn,_=verify(rebuilt/"data.db")
    assert rebuilt_conn.execute("SELECT count(*) FROM commercial_categories").fetchone()[0]==0
    rebuilt_conn.close()
    print("COMMERCIAL_C226_RECOVERY=PASS")
    print("migrations=2; synthetic_fixture_restored=1; sqlite_integrity=ok; fresh_rebuild=ok")
