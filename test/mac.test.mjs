// 맥 상태와 앱 앞으로 가져오기: 가짜 명령.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMac, needMac } from "../lib/mac.mjs";

const DF = "Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/disk3s5 971298980 900156640 38873088 96% 1 2 2% /System/Volumes/Data\n";
const APPS = 'ASN:0x0-0x1-"Finder": ASN:0x0-0x2-"Google_Chrome": ASN:0x0-0x3-"Safari": ASN:0x0-0x4-"카카오톡": ASN:0x0-0x5-"Claude": ASN:0x0-0x6-"Notes": ASN:0x0-0x7-"My_Editor":';
function rig({ batt = "Now drawing from 'AC Power'\n -InternalBattery-0\t100%; charged; 0:00 remaining present: true", df = DF, apps = APPS, stuck = false, fail, aliases } = {}) {
  const opened = [];
  let front = "ASN:0x0-0x1";
  const run = async (bin, args) => {
    if (fail && bin.includes(fail)) throw new Error("없음");
    if (bin.endsWith("pmset")) return batt;
    if (bin.endsWith("df")) return df;
    if (bin.endsWith("memory_pressure")) return "System-wide memory free percentage: 64%";
    if (bin.endsWith("open")) { opened.push(args[0]); if (!stuck) front = args[0].replace("/A/", "").replace(".app", ""); return ""; }
    if (args[0] === "front") return `${front}:`;
    if (args[0] === "info") return `"LSBundlePath"="/A/${args.at(-1)}.app"`;
    return apps;
  };
  return [createMac({ run, pause: async () => {}, aliases }), opened];
}
for (const [batt, re] of [
  [undefined, /배터리 100%, 충전기 연결됨, 완충/],
  ["Now drawing from 'Battery Power'\n -I\t56%; discharging; 3:05 remaining present: true", /56%, 충전기 연결 안 됨, 약 3시간 5분 남음/],
  ["Now drawing from 'Battery Power'\n -I\t56%; discharging; 2:00 remaining present: true", /약 2시간 남음/],
  ["Now drawing from 'Battery Power'\n -I\t56%; discharging; (no estimate) present: true", /남은 시간은 아직 계산 중/],
  ["Now drawing from 'AC Power'\n -I\t40%; charging; 1:10 remaining present: true", /충전 중\(약 1시간 10분 뒤 완충\)/],
  ["Now drawing from 'AC Power'\n -I\t80%; AC attached; not charging present: true", /지금은 충전하지 않음/],
  ["Now drawing from 'AC Power'\n", /배터리 없음/],
]) test(`배터리: ${re}`, async () => assert.match(await rig({ batt })[0].status(), re));

test("저장 공간·메모리, 부족하면 표시, 하나가 실패해도 나머지는 말한다", async () => {
  assert.match(await rig()[0].status(), /995GB 중 40GB 남음\n메모리 여유 64%/);
  assert.match(await rig({ df: DF.replace("38873088", "9765625") })[0].status(), /10GB 남음 \(부족함/);
  assert.match(await rig({ fail: "pmset" })[0].status(), /배터리: 확인하지 못했습니다\n저장 공간 995GB/);
});

for (const [said, asn] of [["크롬 창", 2], ["google chrome", 2], ["사파리 브라우저", 3], ["카톡 창", 4], ["클로드 앱", 5], ["메모장", 6], ["my editor", 7], ["에디터", 7]])
  test(`"${said}" 앞으로`, async () => {
    const [m, opened] = rig({ aliases: { 에디터: "My Editor" } });
    assert.match(await m.front(said), /맨 앞으로 가져왔습니다/);
    assert.deepEqual(opened, [`/A/ASN:0x0-0x${asn}.app`]);
  });

test("꺼진 앱은 켜지 않고, 이미 앞이면 그대로, 겹치면 묻고, 확인 못 하면 그렇게 말한다", async () => {
  const [m, opened] = rig();
  assert.match(await m.front("엑스코드"), /새로 켜지는 않습니다/);
  assert.match(await m.front("파인더"), /이미 맨 앞/);
  assert.match(await m.front(""), /지금 창이 있는 앱: Finder, Google Chrome/);
  assert.match(await rig({ apps: 'ASN:0x0-0x1-"Note_One": ASN:0x0-0x2-"Note_Two":' })[0].front("note"), /2개입니다: Note One, Note Two/);
  assert.deepEqual(opened, []);
  assert.match(await rig({ stuck: true })[0].front("사파리"), /확인하지 못했습니다/);
  assert.match(await rig({ fail: "lsappinfo" })[0].front("사파리"), /하지 못했습니다/);
});

test("잘못 적은 aliases 는 무시한다", async () => assert.match(await rig({ aliases: "x" })[0].front("사파리"), /가져왔습니다/));
test("맥이 아니면 켜지지 않는다", () => assert.throws(() => needMac("linux"), /맥에서만/));
