// 본체와의 호환 시험. 고정한(또는 올리려는) 본체를 실제로 띄우고 가짜 맥 명령으로 도구를 부른다.
// 본체 위치는 HV_CORE_DIR (scripts/core.mjs 가 넣어 준다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CORE = process.env.HV_CORE_DIR;
const MODULE = fileURLToPath(new URL("..", import.meta.url));
const TOKEN = "t".repeat(40);
const RO = "r".repeat(40);

async function withCore({ extensions = [], options, onMac = true }, fn) {
  assert.ok(CORE, "HV_CORE_DIR 가 없습니다. node scripts/core.mjs check 로 실행하세요");
  const d = mkdtempSync(join(tmpdir(), "hv-mod-"));
  const home = join(d, "home");
  mkdirSync(home, { recursive: true });
  const bin = join(d, "bin");
  mkdirSync(bin);
  writeFileSync(join(d, "mac.json"), "[]");
  writeFileSync(join(d, "calls.jsonl"), "");
  const fake = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  fake("pmset", `printf "Now drawing from 'AC Power'\\n -I 71%%; charging; 0:40 remaining present: true\\n"`);
  fake("df", `printf 'h\\n/dev/d 971298980 900156640 38873088 96%% 1 2 2%% /\\n'`);
  fake("memory_pressure", `echo 'System-wide memory free percentage: 64%'`);
  fake("open", `echo "$1" > '${d}/front'`);
  fake("lsappinfo", `case "$1" in
front) if [ -f '${d}/front' ]; then echo 'ASN:0x0-0x2:'; else echo 'ASN:0x0-0x1:'; fi;;
info) echo '"LSBundlePath"="/Applications/Safari.app"';;
*) echo 'ASN:0x0-0x1-"Finder": ASN:0x0-0x2-"Safari":';;
esac`);
  const port = 21000 + Math.floor(Math.random() * 900);
  writeFileSync(join(d, "config.json"), JSON.stringify({ token: TOKEN, roToken: RO, port, allowPrompt: false, herdrPath: join(CORE, "test/fake-herdr.mjs"), extensions, extensionOptions: { mac: options } }));
  const proc = spawn(process.execPath, [join(CORE, "server.mjs")], { env: { ...process.env, HOME: home, HERDR_VOICE_CONFIG: join(d, "config.json"), FAKE_DIR: d, VOICE_MAC_TEST_BIN: onMac ? bin : "" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  proc.stdout.on("data", (b) => (log += b));
  proc.stderr.on("data", (b) => (log += b));
  let id = 0;
  const post = async (path, method, params = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
    const raw = await r.text();
    return JSON.parse(r.headers.get("content-type")?.includes("json") ? raw : raw.split("\n").find((l) => l.startsWith("data: ")).slice(6));
  };
  const tools = async (path) => (await post(path, "tools/list")).result.tools;
  const call = async (name, args = {}) => (await post(`/mcp/${TOKEN}`, "tools/call", { name, arguments: args })).result.content[0].text;
  try {
    await new Promise((res, rej) => {
      proc.stdout.on("data", () => log.includes("listening") && res());
      proc.on("exit", (c) => rej(new Error(`본체가 뜨지 않음(${c}): ${log}`)));
    });
    await fn({ tools, call, getLog: () => log, opened: () => existsSync(join(d, "front")) && readFileSync(join(d, "front"), "utf8").trim() });
  } finally { proc.kill(); rmSync(d, { recursive: true }); }
}
const names = async (tools, path = `/mcp/${TOKEN}`) => (await tools(path)).map((t) => t.name).sort();
const MINE = ["app_front", "mac_status"];

// 본체에 같은 도구가 이미 있으면(본체 것이 이긴다) 아래 둘은 건너뛴다.
let base;
await withCore({}, async ({ tools }) => { base = await names(tools); });
const has = MINE.some((n) => base.includes(n));

test("본체에 도구 두 개만 더해지고 기본 도구는 그대로다", { skip: has }, async () => {
  await withCore({ extensions: [MODULE] }, async ({ tools, getLog }) => {
    assert.deepEqual(await names(tools), [...base, ...MINE].sort());
    assert.ok(!(await names(tools, `/ro/${RO}`)).some((n) => MINE.includes(n)));
    assert.doesNotMatch(getLog(), /추가 모듈을 건너뜀|등록 실패/);
  });
  await withCore({ extensions: [MODULE], options: { appFront: false } }, async ({ tools }) => assert.deepEqual(await names(tools), [...base, "mac_status"].sort()));
});

test("상태 보기와 앱 앞으로 가져오기가 본체를 거쳐 끝까지 간다", { skip: has }, async () => {
  await withCore({ extensions: [MODULE] }, async ({ call, opened }) => {
    assert.match(await call("mac_status"), /배터리 71%, 충전기 연결됨, 충전 중\(약 40분 뒤 완충\)\n저장 공간 995GB 중 40GB 남음\n메모리 여유 64%/);
    assert.match(await call("app_front"), /Finder, Safari/);
    assert.equal(opened(), false);
    assert.match(await call("app_front", { app: "사파리" }), /Safari 창을 맨 앞으로 가져왔습니다/);
    assert.equal(opened(), "/Applications/Safari.app");
  });
});

test("본체에 같은 도구가 이미 있으면 본체는 그대로 돈다", { skip: !has }, async () => {
  await withCore({ extensions: [MODULE] }, async ({ tools }) => assert.deepEqual(await names(tools), base));
});

test("맥이 아니면 까닭을 남기고 건너뛴다", { skip: process.platform === "darwin" }, async () => {
  await withCore({ extensions: [MODULE], onMac: false }, async ({ tools, getLog }) => {
    assert.deepEqual(await names(tools), base);
    assert.match(getLog(), /건너뜀.*맥에서만/);
  });
});
