import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, lstat, readdir, rm } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Required fields of the existing administrative readiness response, not runtime switches.
export const REQUIRED_CAPABILITIES = ['materialConfiguration', 'askLisno', 'projectChatAI', 'chatAttachments', 'executionReminders', 'keyCollectionReminders', 'vendorAccessDelivery'];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COMPONENTS = new Set(['backend', 'frontend']);
const SOURCE_ROOTS = new Set(['backend', 'frontend', 'shared', 'scripts', 'assistant-service', 'ocr-worker']);
const ROOT_FILES = new Set(['render.yaml', 'package.json', 'package-lock.json', '.gitignore']);
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.cache', 'coverage', 'uploads', '.release', '.git']);
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = rows => sha(JSON.stringify(rows));
const validId = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fail = code => { throw new Error(code); };

export function isReleaseSource(path) {
  const parts = path.split('/');
  const name = parts.at(-1);
  return !path.startsWith('/') && !parts.includes('..') &&
    (SOURCE_ROOTS.has(parts[0]) || ROOT_FILES.has(path)) &&
    !parts.some(part => EXCLUDED_DIRS.has(part)) &&
    !/^\.env(?:\.|$)/.test(name) && !/\.(?:pem|key|p12|pfx|log|pyc|tsbuildinfo)$/.test(name) &&
    !/(?:^|[-_.])(?:credentials|secrets)(?:[-_.]|$)/i.test(name);
}

async function fileEntries(root, paths) {
  const entries = [];
  for (const path of [...new Set(paths)].sort()) {
    const full = resolve(root, path);
    if (!full.startsWith(resolve(root) + sep)) fail('UNSAFE_SOURCE_PATH');
    let info;
    try { info = await lstat(full); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (info.isSymbolicLink()) fail('SOURCE_SYMLINK_NOT_SUPPORTED');
    if (!info.isFile()) fail('SOURCE_NOT_A_FILE');
    entries.push({ path, sha256: sha(await readFile(full)), executable: Boolean(info.mode & 0o111) });
  }
  return entries;
}

export async function createSourceManifest(root = ROOT, paths) {
  if (!paths) {
    try {
      paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
    } catch { fail('SOURCE_INVENTORY_UNAVAILABLE'); }
  }
  const files = await fileEntries(root, paths.filter(isReleaseSource));
  if (!files.length) fail('EMPTY_SOURCE_INVENTORY');
  return { schemaVersion: 1, releaseId: digest(files), files };
}

async function json(path) { return JSON.parse(await readFile(path, 'utf8')); }
async function save(path, value) { await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(value, null, 2) + '\n'); }
function componentPath(root, component) { if (!COMPONENTS.has(component)) fail('INVALID_COMPONENT'); return resolve(root, component, 'dist'); }

async function artifactEntries(root, prefix = '') {
  const paths = [];
  for (const entry of await readdir(resolve(root, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (path === 'release.json') continue;
    if (entry.isDirectory()) paths.push(...await artifactEntries(root, path));
    else paths.push(path);
  }
  return paths;
}

export async function parityCheck(root = ROOT) {
  const schema = await readFile(resolve(root, 'backend/src/config/env.ts'), 'utf8');
  let count = 0;
  for (const match of schema.matchAll(/\b([A-Z][A-Z0-9_]*(?:_ENABLED|_ISOLATED))\s*:\s*([^\n]+)/g)) {
    if (match[1] === 'API_DOCS_ENABLED') continue; // Deliberate production security boundary.
    if (!/\.default\(["']true["']\)/.test(match[2])) fail('NONSTANDARD_FEATURE_DEFAULT');
    count++;
  }
  if (count < 6) fail('STANDARD_FEATURE_CONFIGURATION_MISSING');
  const launcher = await readFile(resolve(root, 'scripts/local-chat.mjs'), 'utf8');
  if (/\b[A-Z][A-Z0-9_]*_ENABLED\s*:\s*["'](?:true|false)["']/.test(launcher)) fail('LOCAL_FEATURE_OVERRIDE');
  return { schemaVersion: 1, ready: true, checks: ['enabled-defaults', 'no-local-feature-overrides'] };
}

export async function prepare(component, root = ROOT) {
  await parityCheck(root);
  const out = componentPath(root, component);
  const manifest = await createSourceManifest(root);
  await save(resolve(root, '.release', `${component}-source.json`), manifest);
  // A partial/failed build must not leave an earlier release claiming current success.
  await rm(out, { recursive: true, force: true });
  return { component, releaseId: manifest.releaseId };
}

export async function finalize(component, root = ROOT) {
  const out = componentPath(root, component);
  const before = await json(resolve(root, '.release', `${component}-source.json`));
  const current = await createSourceManifest(root);
  if (before.releaseId !== current.releaseId) fail('SOURCE_CHANGED_DURING_BUILD');
  const entries = await fileEntries(out, await artifactEntries(out));
  const entrypoint = component === 'backend' ? 'server.js' : 'index.html';
  if (!entries.some(row => row.path === entrypoint)) fail('BUILD_ENTRYPOINT_MISSING');
  const apiBaseUrl = component === 'frontend' ? validateApiBase((await json(resolve(out, 'api-target.json'))).apiBaseUrl) : undefined;
  const metadata = { schemaVersion: 1, component, releaseId: current.releaseId, artifactId: digest(entries), ...(apiBaseUrl ? { apiBaseUrl } : {}) };
  await save(resolve(out, 'release.json'), metadata);
  await save(resolve(root, '.release', 'manifest.json'), current);
  return metadata;
}

export async function verifyLocal(root = ROOT) {
  await parityCheck(root);
  const manifest = await json(resolve(root, '.release/manifest.json'));
  const current = await createSourceManifest(root);
  if (manifest.releaseId !== current.releaseId || digest(manifest.files) !== current.releaseId) fail('SOURCE_MANIFEST_MISMATCH');
  const components = {};
  for (const component of COMPONENTS) {
    const out = componentPath(root, component);
    const metadata = await json(resolve(out, 'release.json'));
    if (metadata.schemaVersion !== 1 || metadata.component !== component || metadata.releaseId !== current.releaseId || !validId(metadata.artifactId)) fail('BUILD_RELEASE_MISMATCH');
    if (digest(await fileEntries(out, await artifactEntries(out))) !== metadata.artifactId) fail('BUILD_ARTIFACT_CHANGED');
    components[component] = metadata;
  }
  return { schemaVersion: 1, ready: true, releaseId: current.releaseId, components };
}

export function validateReadiness(report, releaseId, now = Date.now()) {
  if (!report || report.schemaVersion !== 1 || report.ready !== true || report.releaseId !== releaseId) fail('RUNTIME_NOT_READY');
  const checkedAt = Date.parse(report.checkedAt);
  if (!Number.isFinite(checkedAt) || now - checkedAt > 15 * 60_000 || checkedAt > now + 30_000) fail('RUNTIME_REPORT_EXPIRED');
  if (REQUIRED_CAPABILITIES.some(name => report.features?.[name] !== true)) fail('FEATURE_PAUSED');
  if (['assistant', 'database', 'mailConfigured'].some(name => report.dependencies?.[name] !== true)) fail('DEPENDENCY_UNAVAILABLE');
  if (!Array.isArray(report.failures) || report.failures.length) fail('RUNTIME_FAILURES_PRESENT');
}

export function validateApiBase(value) {
  if (typeof value !== 'string' || !value || value !== value.trim() || value.startsWith('//')) fail('INVALID_API_TARGET');
  let url; try { url = new URL(value, 'https://relative.example'); } catch { fail('INVALID_API_TARGET'); }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!value.startsWith('/') && !value.startsWith('https://') && !(value.startsWith('http://') && localHttp)) || url.username || url.password || url.search || url.hash) fail('INVALID_API_TARGET');
  return value.replace(/\/$/, '');
}

function publicOrigin(value) {
  let url; try { url = new URL(value); } catch { fail('INVALID_PUBLIC_ORIGIN'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') fail('INVALID_PUBLIC_ORIGIN');
  return url;
}

export async function remoteMetadata(origin, path, fetcher = fetch) {
  const response = await fetcher(new URL(path, publicOrigin(origin)), { redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) fail('RELEASE_ENDPOINT_UNAVAILABLE');
  const reader = response.body?.getReader();
  if (!reader) fail('RELEASE_ENDPOINT_UNAVAILABLE');
  let size = 0; const chunks = [];
  try {
    for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > 8192) fail('RELEASE_RESPONSE_TOO_LARGE'); chunks.push(next.value); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(() => {}); }
}

export async function preflight({ frontendUrl, backendUrl, readinessReport, serviceId }, root = ROOT, fetcher = fetch) {
  const local = await verifyLocal(root);
  validateReadiness(readinessReport, local.releaseId);
  if (!/^srv-[a-z0-9]+$/.test(serviceId ?? '') || readinessReport.deployment?.serviceId !== serviceId || readinessReport.deployment?.publicOrigin !== publicOrigin(backendUrl).origin) fail('RUNTIME_TARGET_MISMATCH');
  const [frontend, backend] = await Promise.all([
    remoteMetadata(frontendUrl, '/release.json', fetcher),
    remoteMetadata(backendUrl, '/api/v1/health', fetcher)
  ]);
  if (!validId(readinessReport.runtimeIdentity) || backend?.data?.runtimeIdentity !== readinessReport.runtimeIdentity) fail('RUNTIME_CONFIGURATION_MISMATCH');
  for (const [component, metadata] of [['frontend', frontend], ['backend', backend?.data?.release]]) {
    if (metadata?.schemaVersion !== 1 || metadata.component !== component || metadata.releaseId !== local.releaseId || metadata.artifactId !== local.components[component].artifactId) fail('DEPLOYED_RELEASE_MISMATCH');
  }
  const builtApi = new URL(validateApiBase(frontend.apiBaseUrl), publicOrigin(frontendUrl)).href;
  if (builtApi !== new URL('/api/v1', publicOrigin(backendUrl)).href) fail('FRONTEND_API_TARGET_MISMATCH');
  return { schemaVersion: 1, ready: true, releaseId: local.releaseId, verified: ['frontend', 'backend', 'runtime'] };
}

async function main(args) {
  const [command, component] = args;
  if (command === 'parity-check' && args.length === 1) return parityCheck();
  if (command === 'prepare' && args.length === 2) return prepare(component);
  if (command === 'finalize' && args.length === 2) return finalize(component);
  if (command === 'verify-local' && args.length === 1) return verifyLocal();
  if (command === 'preflight' && args.length === 9) {
    const flags = new Map();
    for (let i = 1; i < args.length; i += 2) { if (flags.has(args[i])) fail('INVALID_RELEASE_ARGUMENTS'); flags.set(args[i], args[i + 1]); }
    if (![...flags.keys()].every(key => ['--frontend-url', '--backend-url', '--readiness-report', '--service-id'].includes(key))) fail('INVALID_RELEASE_ARGUMENTS');
    return preflight({ serviceId: flags.get('--service-id'), frontendUrl: flags.get('--frontend-url'), backendUrl: flags.get('--backend-url'), readinessReport: await json(flags.get('--readiness-report')) });
  }
  fail('INVALID_RELEASE_ARGUMENTS');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(error => {
    const code = /^[A-Z_]+$/.test(error?.message ?? '') ? error.message : 'RELEASE_CHECK_FAILED';
    process.stderr.write(JSON.stringify({ ready: false, code }) + '\n'); process.exitCode = 1;
  });
}
