#!/usr/bin/env node
// 실제 맥에서 이 모듈을 읽기로만 써 본다. 음성 서버는 켜지도 건드리지도 않고, 창도 옮기지 않는다.
//   node scripts/try.mjs    배터리·저장 공간·메모리를 읽고, 앱을 앞으로 가져오기 직전까지 가 본다. 앱 이름은 찍지 않는다
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import module from "../index.mjs";
import { createMac } from "../lib/mac.mjs";

const end = (ok, why) => { console.log(`결과: ${ok ? "통과" : "실패"} (${why})`); process.exit(ok ? 0 : 1); };

// 본체 대신 도구를 받아 둔다. z 는 입력 칸을 적을 때만 쓰이므로 아무 말이나 받아 주는 것으로 대신한다.
const z = new Proxy(() => {}, { get: () => z, apply: () => z });
const tools = new Map();
try {
  module.register({ z, options: {}, text: (t) => t, server: { registerTool: (name, _, run) => tools.set(name, run) } });
} catch (e) { end(false, e.message); }
console.log(`모듈 도구: ${[...tools.keys()].join(", ")}`);
const status = (await tools.get("mac_status")({})).split("\n").slice(0, 3);
console.log(status.join("\n"));

// 읽는 명령만 실제로 부르고, 창을 옮기는 open 은 부르지 않고 어느 앱을 열려 했는지만 받아 둔다.
const FAKE = process.env.VOICE_MAC_TEST_BIN;
const READS = ["lsappinfo"], opened = [];
const run = (bin, args) => {
  if (basename(bin) === "open") { opened.push(args.at(-1)); return Promise.resolve(""); }
  if (!READS.includes(basename(bin))) return Promise.reject(new Error("읽는 명령이 아님"));
  return new Promise((ok, no) => execFile(FAKE ? join(FAKE, basename(bin)) : bin, args, { timeout: 4000 }, (e, out) => (e ? no(e) : ok(out))));
};
const mac = createMac({ run, pause: async () => {} });
const listed = /^지금 창이 있는 앱: (.+)$/.exec(await mac.front(""))?.[1];
const apps = !listed || listed === "없음" ? [] : listed.split(", ");
console.log(`창이 있는 앱: ${apps.length}개`);
let front = false;
for (const name of apps) {
  if (opened.length) break;
  if (/이미 맨 앞/.test(await mac.front(name))) front = true;
}
const found = opened.length === 1 && existsSync(opened[0]);
console.log(`앱 위치 찾기: ${found ? "됨(앞으로 가져오지는 않음)" : opened.length ? "찾은 자리에 앱이 없음" : front ? "맨 앞 앱뿐이라 해 보지 못함" : "안 됨"}`);

const missing = status.filter((s) => /확인하지 못했습니다/.test(s)).map((s) => s.split(":")[0]);
if (missing.length) end(false, `${missing.join(", ")}을(를) 읽지 못함`);
if (!apps.length) end(false, "창이 있는 앱을 읽지 못함");
if (!found && !(front && !opened.length)) end(false, "앱 위치를 찾지 못함");
end(true, "읽기만 했고 창은 옮기지 않음");
