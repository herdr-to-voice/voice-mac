#!/usr/bin/env node
// 본체(herdr-voice-mcp)의 버전을 고정해서 받고, 호환 시험을 통과할 때만 올린다. 본체에는 아무것도 쓰지 않는다.
//   node scripts/core.mjs check          core.lock.json 에 고정한 본체로 시험
//   node scripts/core.mjs bump v0.17.0   그 버전(태그·커밋)을 받아 본체 시험 + 이 모듈 시험 → 모두 통과하면 고정값을 바꿈
//   node scripts/core.mjs path           고정한 본체를 받아 둔 폴더
// 본체 주소는 core.lock.json 의 repo. 로컬 폴더에서 받으려면 환경 변수 HV_CORE_SOURCE.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOCK = process.env.HV_CORE_LOCK || join(ROOT, "core.lock.json");
const CACHE = join(ROOT, ".core");
const lock = JSON.parse(readFileSync(LOCK, "utf8"));
const SOURCE = process.env.HV_CORE_SOURCE || lock.repo;
const die = (m) => { console.error(`중단: ${m}`); process.exit(1); };

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}` };
}
const git = (args) => run("git", ["-C", join(CACHE, "git"), ...args]);

function sync() {
  mkdirSync(CACHE, { recursive: true });
  if (!existsSync(join(CACHE, "git"))) {
    const c = run("git", ["clone", "-q", "--bare", SOURCE, join(CACHE, "git")]);
    if (!c.ok) die(`본체를 받지 못했습니다: ${c.out.trim().split("\n").pop()}`);
  } else {
    const f = git(["fetch", "-q", "--tags", SOURCE, "+refs/heads/*:refs/heads/*"]);
    if (!f.ok) die(`본체를 갱신하지 못했습니다: ${f.out.trim().split("\n").pop()}`);
  }
}

function resolve(ref) {
  const r = git(["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
  if (!r.ok) die(`본체에 ${ref} 가 없습니다`);
  return r.out.trim();
}

function checkout(sha) {
  const dir = join(CACHE, sha);
  if (existsSync(dir)) return dir;
  const tmp = `${dir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  let r = run("git", ["clone", "-q", "--no-checkout", join(CACHE, "git"), tmp]);
  if (r.ok) r = run("git", ["-C", tmp, "checkout", "-q", "--detach", sha]);
  if (r.ok) r = run("npm", ["ci", "--silent", "--no-audit", "--no-fund"], { cwd: tmp });
  if (!r.ok) die(`본체 준비 실패: ${r.out.trim().slice(-300)}`);
  renameSync(tmp, dir);
  return dir;
}

function info(dir) {
  const version = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
  const f = join(dir, "extensions.mjs");
  const api = existsSync(f) ? Number(/EXTENSION_API\s*=\s*(\d+)/.exec(readFileSync(f, "utf8"))?.[1]) : 0;
  return { version, api };
}

function testModule(dir) {
  const files = readdirSync(join(ROOT, "test")).filter((f) => f.endsWith(".test.mjs")).map((f) => join("test", f));
  const r = run(process.execPath, ["--test", ...files], { cwd: ROOT, env: { ...process.env, HV_CORE_DIR: dir } });
  console.log(`모듈 시험: ${r.ok ? "통과" : "실패"} (${/pass (\d+)/.exec(r.out)?.[1] ?? "?"}개 통과, ${/fail (\d+)/.exec(r.out)?.[1] ?? "?"}개 실패)`);
  if (!r.ok) console.log(r.out.split("\n").filter((l) => /not ok|✖|Error/.test(l)).slice(0, 8).join("\n"));
  return r.ok;
}

const [cmd, ref] = process.argv.slice(2);
if (cmd === "path" || cmd === "check") {
  sync();
  const dir = checkout(resolve(lock.commit));
  if (cmd === "path") { console.log(dir); process.exit(0); }
  const i = info(dir);
  if (i.version !== lock.version || i.api !== lock.api) die(`고정값과 받은 본체가 다릅니다(버전 ${i.version}, 규격 ${i.api})`);
  console.log(`본체 ${lock.version} (${lock.commit.slice(0, 7)})`);
  process.exit(testModule(dir) ? 0 : 1);
} else if (cmd === "bump" && ref) {
  sync();
  const sha = resolve(ref);
  if (!git(["merge-base", "--is-ancestor", lock.commit, sha]).ok) die("새 버전이 지금 고정한 버전의 뒤가 아닙니다(되돌리기이거나 본체 기록이 바뀜). 고정값은 그대로입니다");
  const dir = checkout(sha);
  const i = info(dir);
  console.log(`후보: 본체 ${i.version} (${sha.slice(0, 7)}), 지금 ${lock.version} (${lock.commit.slice(0, 7)})`);
  if (i.api !== lock.api) die(`연결 규격이 바뀌었습니다(${lock.api} → ${i.api}). 모듈을 먼저 고쳐야 합니다. 고정값은 그대로입니다`);
  const core = run("npm", ["test", "--silent"], { cwd: dir });
  console.log(`본체 시험: ${core.ok ? "통과" : "실패"}`);
  if (!core.ok || !testModule(dir)) die("시험을 통과하지 못해 고정값을 바꾸지 않았습니다");
  writeFileSync(LOCK, JSON.stringify({ ...lock, commit: sha, version: i.version, api: i.api }, null, 2) + "\n");
  console.log(`올렸습니다: ${lock.version} → ${i.version}. core.lock.json 을 커밋하세요.`);
} else {
  console.error("사용: node scripts/core.mjs check | bump <태그·커밋> | path");
  process.exit(1);
}
