// server/forge-apk.js — local-only job runner for the Operator Forge's APK export/auto-install endpoint.
//
// The heavy work lives in tools/android/build-apk.mjs so the same pipeline can be run from a terminal. This module
// owns one job at a time, turns its `[apk] event …` lines into phase progress, keeps a short log tail for the browser,
// enumerates ADB devices for an explicit target choice, and reads the JSON result the pipeline writes to
// .cache/android/last-build.json. It never accepts a caller-supplied command or path.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { listDevices, parseDevices } = require('../tools/android/adb-devices.cjs');
export { parseDevices };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORCHESTRATOR = path.join(ROOT, 'tools', 'android', 'build-apk.mjs');
const CACHE = path.join(ROOT, '.cache', 'android');
const EXPORT_DIR = path.join(ROOT, 'exports', 'operator-forge-apk');
const RESULT = path.join(CACHE, 'last-build.json');
const MAX_LOG_LINES = 200;
const MAX_HISTORY = 8;
const SERIAL = /^[A-Za-z0-9._:-]{1,128}$/;

/** Parse one machine-readable progress line from the orchestrator. Exported for tests. */
export function parseApkEvent(line) {
  const m = /^\[apk\] event (\{.*\})\s*$/.exec(String(line || '').trim());
  if (!m) return null;
  try {
    const ev = JSON.parse(m[1]);
    return ev && typeof ev === 'object' && typeof ev.type === 'string' ? ev : null;
  } catch { return null; }
}

const clone = (v) => v ? JSON.parse(JSON.stringify(v)) : null;

const publicJob = (job) => job ? ({
  id: job.id,
  state: job.state,
  install: job.install,
  startedAt: job.startedAt,
  endedAt: job.endedAt,
  error: job.error,
  result: clone(job.result),
  targetDevice: clone(job.targetDevice),
  progress: clone(job.progress),
  log: job.log.slice(-40),
}) : null;

/** Stream an exported APK to the browser. The path comes from the pipeline's own result file, never from the query. */
export function apkDownloadStream(result) {
  const candidates = [result?.exportLatestPath, result?.exportPath, result?.apkPath];
  for (const c of candidates) {
    const p = path.resolve(c || '');
    const allowed = p.startsWith(CACHE + path.sep) || p.startsWith(EXPORT_DIR + path.sep);
    if (!allowed || !/\.apk$/i.test(p)) continue;
    try {
      const st = fsSync.statSync(p);
      if (st.isFile()) return { path: p, name: path.basename(p), size: st.size };
    } catch {}
  }
  return null;
}

function applyEvent(job, ev) {
  job.progress = job.progress || { percent: null, etaMs: null, steps: [] };
  const steps = job.progress.steps;
  const find = () => steps.find((s) => s.id === ev.id);
  if (ev.type === 'phase') {
    job.progress.id = ev.id;
    job.progress.label = ev.label || ev.id;
    job.progress.detail = ev.detail || '';
    job.progress.percent = Number.isFinite(ev.percent) ? ev.percent : null;
    job.progress.etaMs = Number.isFinite(ev.etaMs) ? ev.etaMs : null;
    job.progress.elapsedMs = Number.isFinite(ev.elapsedMs) ? ev.elapsedMs : 0;
    if (ev.id && !find()) steps.push({ id: ev.id, label: ev.label || ev.id, state: 'running' });
  } else if (ev.type === 'progress') {
    job.progress.id = ev.id || job.progress.id;
    job.progress.percent = Number.isFinite(ev.percent) ? ev.percent : job.progress.percent;
    job.progress.etaMs = Number.isFinite(ev.etaMs) ? ev.etaMs : job.progress.etaMs;
    job.progress.detail = ev.detail || job.progress.detail;
    job.progress.elapsedMs = Number.isFinite(ev.elapsedMs) ? ev.elapsedMs : job.progress.elapsedMs;
  } else if (ev.type === 'phase-done') {
    const step = find();
    if (step) { step.state = 'done'; step.durationMs = ev.durationMs || 0; }
    job.progress.elapsedMs = Number.isFinite(ev.elapsedMs) ? ev.elapsedMs : job.progress.elapsedMs;
  } else if (ev.type === 'done') {
    job.progress.percent = 100;
    job.progress.etaMs = 0;
    job.progress.elapsedMs = Number.isFinite(ev.elapsedMs) ? ev.elapsedMs : job.progress.elapsedMs;
  } else if (ev.type === 'failed') {
    job.progress.error = ev.error || '';
  }
  if (steps.length > 16) steps.splice(0, steps.length - 16);
}

export function createForgeApkBuilder({ log = console } = {}) {
  /** @type {Map<string, any>} */
  const jobs = new Map();
  let active = null;

  const finish = (job, result, error) => {
    job.result = result || null;
    job.error = error || null;
    job.state = error ? 'error' : 'done';
    job.endedAt = new Date().toISOString();
    active = null;
    if (result?.targetDevice) job.targetDevice = result.targetDevice;
    if (job.progress) {
      job.progress.percent = error ? job.progress.percent : 100;
      job.progress.etaMs = 0;
    }
    const line = error ? `[forge-apk] failed: ${error}` : `[forge-apk] exported ${result?.apkPath || '(unknown)'}`;
    if (error && typeof log.warn === 'function') log.warn(line);
    else if (typeof log.info === 'function') log.info(line);
    else if (typeof log === 'function') log(line);
  };

  const pushLog = (job, stream, chunk) => {
    const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    for (const line of text.split(/\r?\n/)) {
      if (!line) continue;
      const ev = parseApkEvent(line);
      if (ev) { applyEvent(job, ev); continue; }
      job.log.push({ stream, line });
      if (job.log.length > MAX_LOG_LINES) job.log.shift();
    }
  };

  return {
    devices() {
      return listDevices();
    },
    start({ install = true, serial = '' } = {}) {
      if (active && active.state === 'running') return { ok: false, conflict: true, job: publicJob(active) };
      let targetDevice = null;
      if (install) {
        const clean = String(serial || '').trim();
        if (!SERIAL.test(clean)) return { ok: false, status: 400, error: 'select a connected ADB device before installing' };
        const found = listDevices();
        if (!found.ok) return { ok: false, status: 409, error: found.error || 'ADB device list unavailable' };
        targetDevice = found.devices.find((d) => d.serial === clean && d.state === 'device');
        if (!targetDevice) return { ok: false, status: 409, error: `ADB device ${clean} is not connected/authorized` };
      }

      const id = randomUUID();
      const job = {
        id, state: 'running', install: !!install, startedAt: new Date().toISOString(),
        endedAt: null, error: null, result: null, targetDevice: clone(targetDevice),
        progress: { percent: null, etaMs: null, id: 'starting', label: 'Starting APK export', steps: [] },
        log: [],
      };
      jobs.set(id, job);
      while (jobs.size > MAX_HISTORY) jobs.delete(jobs.keys().next().value);
      active = job;

      const args = install ? ['--install'] : [];
      const env = { ...process.env };
      if (install) env.SP_ADB_SERIAL = targetDevice.serial;
      delete env.SP_APK_STAGE; // the server always exports its own checkout's staged tree
      const child = spawn(process.execPath, [ORCHESTRATOR, ...args], {
        cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.on('data', (c) => pushLog(job, 'stdout', c));
      child.stderr.on('data', (c) => pushLog(job, 'stderr', c));
      child.once('error', (e) => finish(job, null, e.message || String(e)));
      child.once('close', async (code) => {
        let result = null;
        try { result = JSON.parse(await fs.readFile(RESULT, 'utf8')); } catch { /* handled below */ }
        if (code === 0 && result?.ok) finish(job, result, null);
        else finish(job, result, result?.error || `APK build exited with code ${code}`);
      });
      return { ok: true, conflict: false, job: publicJob(job) };
    },
    status(id) {
      if (id) return publicJob(jobs.get(id)) || null;
      if (active) return publicJob(active);
      const ids = [...jobs.keys()];
      return ids.length ? publicJob(jobs.get(ids[ids.length - 1])) : null;
    },
    download(id) {
      const job = id ? jobs.get(id) : null;
      return job?.result ? apkDownloadStream(job.result) : null;
    },
    async exports() {
      try {
        await fs.mkdir(EXPORT_DIR, { recursive: true });
        const names = (await fs.readdir(EXPORT_DIR)).filter((n) => /.apk$/i.test(n));
        const files = await Promise.all(names.map(async (name) => {
          const pth = path.join(EXPORT_DIR, name);
          const st = await fs.stat(pth).catch(() => null);
          if (!st?.isFile()) return null;
          return { name, size: st.size, mtimeMs: st.mtimeMs, latest: name === 'latest.apk' };
        }));
        files.sort((a, b) => (b?.mtimeMs || 0) - (a?.mtimeMs || 0));
        return { dir: EXPORT_DIR, files: files.filter(Boolean) };
      } catch (e) {
        return { dir: EXPORT_DIR, files: [], error: e?.message || String(e) };
      }
    },
    exportFile(name) {
      const base = path.basename(String(name || ''));
      if (!base || base !== name || !/.apk$/i.test(base)) return null;
      const pth = path.resolve(EXPORT_DIR, base);
      if (!pth.startsWith(EXPORT_DIR + path.sep)) return null;
      try {
        const st = fsSync.statSync(pth);
        if (!st.isFile()) return null;
        return { path: pth, name: base, size: st.size };
      } catch { return null; }
    },
    stream(pathname) {
      return createReadStream(pathname);
    },
  };
}

export default createForgeApkBuilder;
