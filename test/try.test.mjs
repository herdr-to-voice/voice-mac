// scripts/try.mjs: 가짜 명령으로 돈다. open 을 부르면 흔적이 남는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TRY = fileURLToPath(new URL("../scripts/try.mjs", import.meta.url));
function rig({ batt = "Now drawing from 'AC Power'\n -I\t80%; charging; 1:10 remaining", apps = 'ASN:0x0-0x1-"Finder": ASN:0x0-0x2-"My_Secret_App":', bundle = true } = {}) {
  const d = mkdtempSync(join(tmpdir(), "mac-try-")), app = join(d, "X.app");
  if (bundle) mkdirSync(app);
  const put = (n, body) => writeFileSync(join(d, n), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  put("pmset", `cat <<'X'\n${batt}\nX`);
  put("df", "echo 'Filesystem 1024-blocks Used Available'; echo '/dev/d 971298980 1 388730880 1% /'");
  put("memory_pressure", "echo 'System-wide memory free percentage: 64%'");
  put("open", `touch ${d}/opened`);
  put("lsappinfo", `case "$1" in front) echo 'ASN:0x0-0x1:';; info) echo '"LSBundlePath"="${app}"';; *) echo '${apps}';; esac`);
  try {
    const p = spawnSync(process.execPath, [TRY], { env: { ...process.env, VOICE_MAC_TEST_BIN: d }, encoding: "utf8" });
    return { out: p.stdout + p.stderr, code: p.status, opened: existsSync(join(d, "opened")) };
  } finally { rmSync(d, { recursive: true }); }
}

test("읽기만 하고, 창을 옮기지 않으며, 앱 이름을 찍지 않는다", () => {
  const r = rig();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /배터리 80%[\s\S]*저장 공간 995GB 중 398GB[\s\S]*메모리 여유 64%[\s\S]*앱: 2개\n앱 위치 찾기: 됨[\s\S]*결과: 통과/);
  assert.equal(r.opened, false);
  assert.doesNotMatch(r.out, /Secret|Finder/);
});
test("맨 앞 앱 하나뿐이면 해 보지 못했다고 말한다", () => assert.match(rig({ apps: 'ASN:0x0-0x1-"Finder":' }).out, /해 보지 못함[\s\S]*결과: 통과/));
test("읽지 못하거나 앱이 없으면 실패로 말한다", () => {
  assert.match(rig({ batt: "?" }).out, /결과: 실패 \(배터리/);
  assert.match(rig({ apps: "" }).out, /결과: 실패 \(창이/);
  assert.match(rig({ bundle: false }).out, /결과: 실패 \(앱 위치/);
});
