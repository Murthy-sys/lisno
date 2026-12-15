import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createSourceManifest, isReleaseSource, prepare, finalize, verifyLocal, parityCheck, REQUIRED_CAPABILITIES, validateReadiness, remoteMetadata, preflight, validateApiBase } from './release.mjs';
const roots = [];
const schemaFixture = ['ASK_LISNO', 'PROJECT_CHAT_AI', 'EXECUTION_REMINDERS', 'KEY_COLLECTION_REMINDERS', 'CHAT_ATTACHMENTS', 'VENDOR_ACCESS_DELIVERY'].map(key => `${key}_ENABLED: z.enum(['true', 'false']).default('true'),`).join('\n');
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
async function put(root, path, content) { await mkdir(join(root, path, '..'), {recursive:true}); await writeFile(join(root,path),content); }
async function fixture() {
 const root=await mkdtemp(join(tmpdir(),'lisno-release-test-')); roots.push(root);
 execFileSync('git',['init','--quiet'],{cwd:root});
 await put(root,'backend/src/config/env.ts',schemaFixture);
 await put(root,'scripts/local-chat.mjs','// forwards environment unchanged');
 await put(root,'frontend/src/App.tsx','export const app = 1;');
 return root;
}
async function built() {
 const root=await fixture();
 for(const component of ['backend','frontend']) {
  await prepare(component,root);
  await put(root,component+'/dist/'+(component==='backend'?'server.js':'index.html'),'compiled '+component);
  if(component==='frontend') await put(root,'frontend/dist/api-target.json',JSON.stringify({apiBaseUrl:'https://api.example.test/api/v1'}));
  await finalize(component,root);
 }
 return root;
}
function readiness(id) { return { schemaVersion:1,ready:true,releaseId:id,checkedAt:new Date().toISOString(),features:Object.fromEntries(REQUIRED_CAPABILITIES.map(name => [name,true])),dependencies:{assistant:true,database:true,mailConfigured:true},failures:[],runtimeIdentity:'c'.repeat(64),deployment:{serviceId:'srv-example123',publicOrigin:'https://api.example.test'} }; }

test('release inventory excludes secrets/runtime output and includes all intended source areas',()=>{
 for(const path of ['backend/.env','backend/.env.production','frontend/dist/a.js','backend/uploads/a.pdf','assistant-service/.venv/main.py','scripts/private-key.pem','../backend/a.ts']) assert.equal(isReleaseSource(path),false,path);
 for(const path of ['backend/src/a.ts','frontend/src/App.tsx','shared/a.ts','assistant-service/src/a.py','ocr-worker/src/a.py','scripts/a.mjs','render.yaml']) assert.equal(isReleaseSource(path),true,path);
});
test('untracked source participates in fingerprint; excluded secrets do not',async()=>{
 const root=await fixture(); const first=await createSourceManifest(root);
 await put(root,'backend/.env','PRIVATE_VALUE=do-not-publish');
 assert.equal((await createSourceManifest(root)).releaseId,first.releaseId);
 await put(root,'shared/new.ts','export const value=1');
 assert.notEqual((await createSourceManifest(root)).releaseId,first.releaseId);
});
test('source symlinks fail closed',async()=>{
 const root=await fixture(); await symlink('/etc/hosts',join(root,'backend/src/link.ts'));
 await assert.rejects(createSourceManifest(root),/SOURCE_SYMLINK_NOT_SUPPORTED/);
});
test('new feature gates and forced local defaults fail parity check',async()=>{
 const root=await fixture(); await parityCheck(root);
 await put(root,'backend/src/config/env.ts',schemaFixture+'\nNEW_FEATURE_ENABLED: false');
 await assert.rejects(parityCheck(root),/NONSTANDARD_FEATURE_DEFAULT/);
 await put(root,'backend/src/config/env.ts',schemaFixture);
 await put(root,'scripts/local-chat.mjs','ASK_LISNO_ENABLED: "true"');
 await assert.rejects(parityCheck(root),/LOCAL_FEATURE_OVERRIDE/);
});
test('matching source and artifacts verify and edited artifacts fail',async()=>{
 const root=await built(); assert.equal((await verifyLocal(root)).ready,true);
 await put(root,'frontend/dist/index.html','changed artifact');
 await assert.rejects(verifyLocal(root),/BUILD_ARTIFACT_CHANGED/);
});
test('stale source and build-time source edits fail',async()=>{
 const root=await built(); await put(root,'frontend/src/App.tsx','changed');
 await assert.rejects(verifyLocal(root),/SOURCE_MANIFEST_MISMATCH/);
 await prepare('frontend',root); await put(root,'frontend/dist/index.html','build');
 await put(root,'frontend/src/App.tsx','changed during build');
 await assert.rejects(finalize('frontend',root),/SOURCE_CHANGED_DURING_BUILD/);
});
test('prepare removes stale artifacts and incomplete build cannot finalize',async()=>{
 const root=await built(); await prepare('backend',root);
 await assert.rejects(readFile(join(root,'backend/dist/release.json')));
 await mkdir(join(root,'backend/dist'),{recursive:true});
 await assert.rejects(finalize('backend',root),/BUILD_ENTRYPOINT_MISSING/);
});
test('runtime evidence rejects paused features, missing dependencies, stale report or wrong release',()=>{
 const id='a'.repeat(64); const report=readiness(id); validateReadiness(report,id);
 assert.throws(()=>validateReadiness({...report,features:{...report.features,askLisno:false}},id),/FEATURE_PAUSED/);
 assert.throws(()=>validateReadiness({...report,dependencies:{...report.dependencies,assistant:false}},id),/DEPENDENCY_UNAVAILABLE/);
 assert.throws(()=>validateReadiness({...report,checkedAt:new Date(0).toISOString()},id),/RUNTIME_REPORT_EXPIRED/);
 assert.throws(()=>validateReadiness(report,'b'.repeat(64)),/RUNTIME_NOT_READY/);
});
test('remote metadata uses bounded JSON, no redirects and requires public HTTPS origins',async()=>{
 await assert.rejects(remoteMetadata('http://example.test','/release.json'),/INVALID_PUBLIC_ORIGIN/);
 await assert.rejects(remoteMetadata('https://user:secret@example.test','/release.json'),/INVALID_PUBLIC_ORIGIN/);
 await assert.rejects(remoteMetadata('https://example.test','/release.json',async()=>new Response('x'.repeat(9000),{headers:{'content-type':'application/json'}})),/RELEASE_RESPONSE_TOO_LARGE/);
 assert.deepEqual(await remoteMetadata('https://example.test','/release.json',async(_url,options)=>{assert.equal(options.redirect,'error');return Response.json({ok:true});}),{ok:true});
});
test('preflight proves served frontend/backend release IDs match reviewed source',async()=>{
 const root=await built(); const local=await verifyLocal(root); const report=readiness(local.releaseId);
 const options={serviceId:'srv-example123',frontendUrl:'https://frontend.example.test',backendUrl:'https://api.example.test',readinessReport:report};
 const fetcher=async url=>Response.json(url.pathname==='/release.json'?local.components.frontend:{data:{status:'ok',runtimeIdentity:report.runtimeIdentity,release:local.components.backend}});
 assert.equal((await preflight(options,root,fetcher)).ready,true);
 await assert.rejects(preflight({...options,serviceId:'srv-other'},root,fetcher),/RUNTIME_TARGET_MISMATCH/);
 await assert.rejects(preflight(options,root,async url=>Response.json(url.pathname==='/release.json'?{...local.components.frontend,artifactId:'b'.repeat(64)}:{data:{runtimeIdentity:report.runtimeIdentity,release:local.components.backend}})),/DEPLOYED_RELEASE_MISMATCH/);
 await assert.rejects(preflight(options,root,async url=>Response.json(url.pathname==='/release.json'?{...local.components.frontend,apiBaseUrl:'https://wrong.example.test/api/v1'}:{data:{runtimeIdentity:report.runtimeIdentity,release:local.components.backend}})),/FRONTEND_API_TARGET_MISMATCH/);
 await assert.rejects(preflight(options,root,async url=>Response.json(url.pathname==='/release.json'?{...local.components.frontend,releaseId:'b'.repeat(64)}:{data:{runtimeIdentity:report.runtimeIdentity,release:local.components.backend}})),/DEPLOYED_RELEASE_MISMATCH/);
 await assert.rejects(preflight(options,root,async url=>Response.json(url.pathname==='/release.json'?local.components.frontend:{data:{runtimeIdentity:'d'.repeat(64),release:local.components.backend}})),/RUNTIME_CONFIGURATION_MISMATCH/);
});

test('local loopback API builds remain valid while public HTTP and credentials are rejected',()=>{
 for(const value of ['http://localhost:3000/api/v1','http://127.0.0.1:3000/api/v1','http://[::1]:3000/api/v1','/api/v1','https://api.example.test/api/v1']) assert.equal(validateApiBase(value),value);
 for(const value of ['http://public.example.test/api/v1','https://user:secret@api.example.test/api/v1','//api.example.test/api/v1','relative-path']) assert.throws(()=>validateApiBase(value),/INVALID_API_TARGET/);
});
