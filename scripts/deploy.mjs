// scripts/deploy.mjs — (fork) one command, run on the operator's own PC, for the one self-hosted server. It only runs
// the ordinary commands over `ssh`, in the right order. A server that asks for a sudo password gets the one remembered
// for this Windows user (scripts/ssh-sudo.mjs, shared with release.mjs); `--forget-sudo` deletes it.
//
//   prepare   on the server: move the checkout to the commit, start the new generation, wait for its /healthz,
//             list it as prepared. Nobody is sent there: players keep the current generation. Prints the id and the
//             private test URL (https://<your site>/_build/<gen>/). Nothing changes for players if it fails.
//   activate  checks that <gen> is prepared (or already current) and answering, and refuses otherwise without
//             switching; then makes it current.
//   deploy    prepare, then activate at once.
//
//   node scripts/deploy.mjs prepare  --host <ssh host> [--ref origin/dev-0.2]
//   node scripts/deploy.mjs activate <gen> --host <ssh host>
//   node scripts/deploy.mjs deploy   --host <ssh host> [--ref origin/dev-0.2]
//   node scripts/deploy.mjs status   --host <ssh host>
//   node scripts/deploy.mjs announce --host <ssh host> --minutes 5 "Restart in 5 minutes"
//
// The host is an ssh name from ~/.ssh/config. SP_DEPLOY_HOSTS may hold it instead of --host. Node's own modules only.
//
// A prepared generation that is never activated is stopped by reap after PREPARED_MAX_AGE_MS (scripts/generations.mjs).

import { spawnSync, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { newGenId, PREPARED_MAX_AGE_MS } from './generations.mjs';
import { GEN_ID_RE } from '../shared/gen.js';
import { sudoRunners } from './ssh-sudo.mjs';
import * as sudoStore from './release-sudo.mjs';

const APP = '/opt/stronghold/app';
const AS_APP = 'sudo -u stronghold';
const DEFAULT_REF = 'origin/dev-0.2';
export const COMMANDS = Object.freeze(['prepare', 'activate', 'deploy', 'status', 'announce']);

/** Quote for a POSIX shell. @param {string} s */
export const shQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** Exit code of a prepare that refused because the server's checkout has local changes (nothing was changed). */
export const PREPARE_LOCAL_CHANGES = 3;

/**
 * The shell line that prepares a generation on the server.
 * (fork, 2026-11-13) The checkout in APP moves to the exact release commit with fetch + `reset --hard`, not
 * `pull --ff-only`, so it works whether or not the server's commit is an ancestor of the release (after a force push
 * it is not, and a fast-forward pull fails).
 * - First, before anything changes: `git status --porcelain --untracked-files=no`. A local change to any tracked file
 *   other than data/assets.json (which the server rewrites itself) refuses: the list is printed, nothing is reset and
 *   that server's prepare stops with exit PREPARE_LOCAL_CHANGES. So `reset --hard` never throws away an edit.
 * - Never `git clean`: untracked and ignored files stay as they are. The art (public/assets/), the 4 fx lists and
 *   clip-bounds.json are gitignored, so the reset never touches them. (An untracked file at a path the release starts
 *   tracking is replaced by the release's file, as a checkout would.)
 * - Only APP: the generations' own folders are made by generations.mjs from the commit.
 * @param {{ gen: string, commit: string, noArt?: boolean }} o commit: the full or short commit id (hex only)
 */
export function prepareCommand({ gen, commit, noArt = false }) {
  if (!/^[0-9a-f]{4,64}$/.test(String(commit))) throw new Error(`prepare: not a commit id: ${commit}`);
  const inner = [
    `cd ${APP}`,
    `st=$(${AS_APP} git status --porcelain --untracked-files=no)`,
    `changed=$(printf '%s\n' "$st" | grep -v -e '^$' -e '^.. data/assets\.json$' || true)`,
    `if [ -n "$changed" ]; then echo "prepare refused: tracked files in ${APP} have local changes (nothing was changed; commit, move or undo them first):"; printf '%s\n' "$changed"; exit ${PREPARE_LOCAL_CHANGES}; fi`,
    `${AS_APP} git checkout -- data/assets.json`,
    `${AS_APP} git fetch --quiet origin`,
    `${AS_APP} git cat-file -e ${commit}^{commit}`,
    `${AS_APP} git reset --quiet --hard ${commit}`,
    `node scripts/generations.mjs deploy --prepare --gen ${gen} --ref ${commit}${noArt ? ' --no-art' : ''}`,
  ].join(' && ');
  return `sudo bash -c ${shQuote(inner)}`;
}

export const activateCommand = (gen) => `sudo bash -c ${shQuote(`cd ${APP} && node scripts/generations.mjs activate ${gen}`)}`;
/** No sudo: it only reads generations.json and the generation's /healthz, and its output is read back over ssh. */
export const checkCommand = (gen) => `cd ${APP} && node scripts/generations.mjs check ${shQuote(gen)}`;
/**
 * The same check through `sudo -n` (never prompts: no password → fails at once), for a server whose /opt/stronghold
 * the login user cannot enter (drwxr-x--- stronghold).
 */
export const sudoCheckCommand = (gen) => `sudo -n bash -c ${shQuote(checkCommand(gen))}`;
export const statusCommand = () => `sudo bash -c ${shQuote(`cd ${APP} && node scripts/generations.mjs status`)}`;
export const announceCommand = (minutes, text) => `sudo bash -c ${shQuote(`cd ${APP} && ${AS_APP} node scripts/announce.mjs --minutes ${Number(minutes)} ${shQuote(text)}`)}`;

/** The argument after a flag. */
const flag = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

/**
 * The command line, checked: `{ error }` (null for a bare call: print the usage) or the parsed command.
 * @param {string[]} argv @param {Record<string, string | undefined>} [env]
 */
export function parseArgs(argv, env = process.env) {
  const [cmd, ...args] = argv;
  if (!COMMANDS.includes(cmd)) return { error: cmd ? `unknown command "${cmd}"` : null };
  const host = String(flag(args, '--host') || env.SP_DEPLOY_HOSTS || '').trim();
  if (args.includes('--host') && !host) return { error: '--host needs an ssh host name' };
  if (!host) return { error: 'no server: pass --host <ssh host> (or set SP_DEPLOY_HOSTS)' };
  if (!/^[A-Za-z0-9._@-]+$/.test(host)) return { error: `not an ssh host name: ${host}` };
  const o = { cmd, host };
  if (cmd === 'activate') {
    const gen = args[0];
    if (!gen || gen.startsWith('--')) return { error: 'activate needs the generation id that prepare printed: activate <gen> --host …' };
    if (!GEN_ID_RE.test(gen)) return { error: `"${gen}" is not a generation id` };
    o.gen = gen;
  }
  if (cmd === 'prepare' || cmd === 'deploy') {
    const ref = flag(args, '--ref');
    if (args.includes('--ref') && (!ref || ref.startsWith('--'))) return { error: '--ref needs a git ref, e.g. --ref origin/dev-0.2' };
    o.ref = ref || DEFAULT_REF;
  }
  if (cmd === 'announce') {
    const minutes = Number(flag(args, '--minutes') ?? 5);
    const text = args[args.length - 1];
    const before = args[args.length - 2];
    if (!(minutes >= 0)) return { error: '--minutes needs a number' };
    if (!text || text.startsWith('--') || before === '--host' || before === '--minutes') return { error: 'announce needs the text last, in quotes' };
    o.minutes = minutes;
    o.text = text;
  }
  return o;
}

/** The `[check] {json}` line of `generations.mjs check`, or null (no such line: older code there, or no answer). @param {string} stdout */
export function parseCheck(stdout) {
  const line = String(stdout || '').split(/\r?\n/).find((l) => l.startsWith('[check] '));
  if (!line) return null;
  try { return JSON.parse(line.slice('[check] '.length)); } catch { return null; }
}

/**
 * Why `gen` must not be activated yet: one line for a server that is not ready, and a mismatch of builds. Empty: go.
 * @param {string} gen @param {{ host: string, check: any }[]} results
 */
export function checkProblems(gen, results) {
  const out = [];
  for (const { host, check } of results) {
    if (!check) out.push(`${host}: no answer from "generations.mjs check" (is ${gen} prepared there, with this code?)`);
    else if (!check.ok) out.push(`${host}: ${check.reason || check.state}`);
  }
  const builds = new Set(results.map((r) => r.check?.build).filter(Boolean));
  if (builds.size > 1) out.push(`the servers run different builds of ${gen}: ${[...builds].join(', ')}`);
  return out;
}

function ssh(host, line) {
  console.log(`\n=== ${host} ===`);
  const r = spawnSync('ssh', ['-t', host, line], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`${host}: the command failed (exit ${r.status ?? r.error?.message})`);
}

/**
 * `generations.mjs check` on the server: without sudo first, then through `sudo -n` when that gave no `[check]` line
 * (e.g. Permission denied on /opt/stronghold). The first try's errors are shown only when the fallback fails too.
 * @param {string} host @param {string} gen
 * @param {(host: string, cmd: string) => { stdout?: string, stderr?: string }} run one ssh call, output captured
 * @returns {{ check: any, stderr: string }}
 */
export function checkOnHost(host, gen, run) {
  const first = run(host, checkCommand(gen));
  const check = parseCheck(first.stdout);
  if (check) return { check, stderr: '' };
  const second = run(host, sudoCheckCommand(gen));
  const viaSudo = parseCheck(second.stdout);
  if (viaSudo) return { check: viaSudo, stderr: '' };
  return { check: null, stderr: [first.stderr, second.stderr].map((e) => String(e || '').trim()).filter(Boolean).join('\n') };
}

const sshCapture = (host, cmd) => spawnSync('ssh', [host, cmd], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true });

function checkOne(host, gen, capture = sshCapture) {
  const { check, stderr } = checkOnHost(host, gen, capture);
  if (stderr) console.error(`[${host}] ${stderr.replace(/\n/g, `\n[${host}] `)}`);
  return { host, check };
}

/**
 * Prepare on the server; returns the generation id. (fork) `io` swaps the ssh calls (scripts/release.mjs feeds a
 * remembered sudo password through them): ssh(host, line) streams and throws on failure, capture(host, line) returns
 * { stdout, stderr }.
 * @param {{ host: string, ref: string }} o
 * @param {{ ssh?: (host: string, line: string) => void, capture?: (host: string, line: string) => { stdout?: string, stderr?: string } }} [io]
 */
export function prepare(o, io = {}) {
  const run = io.ssh || ssh;
  const commit = execFileSync('git', ['rev-parse', '--verify', `${o.ref}^{commit}`], { encoding: 'utf8', windowsHide: true }).trim();
  const gen = newGenId();
  console.log(`[prepare] generation ${gen}, commit ${commit.slice(0, 10)} (${o.ref}) on ${o.host}`);
  run(o.host, prepareCommand({ gen, commit }));
  const result = checkOne(o.host, gen, io.capture);
  const problems = checkProblems(gen, [result]);
  if (problems.length) throw new Error(`prepared, but not ready:\n  ${problems.join('\n  ')}`);
  console.log(`\n[prepare] ${gen} is prepared (build ${result.check.build}). Players are not sent there.`);
  console.log(`  Private test: https://<your site>/_build/${gen}/`);
  console.log(`  Then: node scripts/deploy.mjs activate ${gen} --host ${o.host}`);
  console.log(`  Not activated within ${PREPARED_MAX_AGE_MS / 3600_000} h of its start, it is stopped as abandoned (reap).`);
  return gen;
}

function activate(o, gen, io) {
  const problems = checkProblems(gen, [checkOne(o.host, gen, io.capture)]);
  if (problems.length) throw new Error(`refusing to activate ${gen}; no server was switched:\n  ${problems.join('\n  ')}`);
  console.log(`[activate] ${gen} is ready on ${o.host}; switching players over`);
  io.ssh(o.host, activateCommand(gen));
  console.log(`\n[activate] ${gen} is current.`);
}

/**
 * (fork) The ssh calls, through the host's sudo runner (scripts/ssh-sudo.mjs): ssh(host, line) streams and throws on
 * failure, capture(host, line, { input }) returns { status, stdout, stderr }.
 * @param {Map<string, { stream: (l: string) => void, capture: (l: string, o?: { input?: string }) => { status: number|null, stdout: string, stderr: string } } | null>} runners
 */
export function runnerIo(runners) {
  const get = (host) => {
    const r = runners.get(host);
    if (!r) throw new Error(`${host}: no ssh runner`);
    return r;
  };
  return { ssh: (host, line) => get(host).stream(line), capture: (host, line, opts) => get(host).capture(line, opts) };
}

export function main(argv, { runnersFor = (host) => sudoRunners([{ host }]), store = sudoStore } = {}) {
  if (argv.includes('--forget-sudo')) {
    const gone = store.forget();
    console.log(gone.length ? `[sudo] forgotten: ${gone.join(', ')}` : '[sudo] no remembered password');
    return 0;
  }
  const o = parseArgs(argv);
  if (o.error !== undefined) {
    if (o.error) console.error(`[deploy] ${o.error}`);
    console.log('usage: node scripts/deploy.mjs prepare|deploy --host <ssh host> [--ref <git ref>]\n'
      + '       node scripts/deploy.mjs activate <gen> --host <ssh host>\n'
      + '       node scripts/deploy.mjs status --host <ssh host>\n'
      + '       node scripts/deploy.mjs announce --host <ssh host> [--minutes 5] "text"\n'
      + '       node scripts/deploy.mjs --forget-sudo   (delete the remembered sudo password)');
    return o.error === null ? 0 : 1;
  }
  const io = runnerIo(runnersFor(o.host));
  if (o.cmd === 'status') { io.ssh(o.host, statusCommand()); return 0; }
  if (o.cmd === 'announce') { io.ssh(o.host, announceCommand(o.minutes, o.text)); return 0; }
  if (o.cmd === 'prepare') { prepare(o, io); return 0; }
  if (o.cmd === 'activate') { activate(o, o.gen, io); return 0; }
  activate(o, prepare(o, io), io);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    console.error(`\n[deploy] stopped: ${e.message || e}`);
    console.error('The server keeps its old generation. Fix the cause and run the same command again.');
    process.exit(1);
  }
}
