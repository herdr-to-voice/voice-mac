// 맥 상태(배터리·저장 공간·메모리)와 켜져 있는 앱 창을 앞으로 가져오기.
// macOS 에 들어 있는 명령만 쓴다. 관리자 권한·자동화 허가를 쓰지 않고, 인터넷에 연결하지 않는다.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { basename, join } from "node:path";

// 시험용: 가짜 명령이 든 폴더. 실제로 쓸 때는 비어 있다.
const FAKE = process.env.VOICE_MAC_TEST_BIN;
export function needMac(platform = process.platform) {
  if (!FAKE && platform !== "darwin") throw new Error("맥에서만 쓸 수 있습니다");
}

const exec = (bin, args, timeout = 4000) => new Promise((resolve, reject) => {
  execFile(FAKE ? join(FAKE, basename(bin)) : bin, args, { timeout, killSignal: "SIGKILL", env: { ...process.env, LC_ALL: "en_US.UTF-8" } }, (e, out) => {
    if (e?.killed) return reject(new Error("응답 제한 시간 초과"));
    if (e) return reject(new Error(`${basename(bin)} 명령이 실패했습니다`));
    resolve(out);
  });
});

const norm = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/[\s\-_·.,]+/g, "");
// 말로 부르는 이름 → 앱 이름 후보. 맥의 언어에 따라 이름이 달라서 둘을 함께 적는다. 내 앱은 설정 aliases 에 더한다.
const ALIASES = {
  크롬: ["Google Chrome"], 사파리: ["Safari"], 파인더: ["Finder"], 클로드: ["Claude"], 엑스코드: ["Xcode"], 슬랙: ["Slack"],
  카톡: ["카카오톡", "KakaoTalk"], 카카오톡: ["KakaoTalk"], 메모장: ["메모", "Notes"], 메모: ["Notes"], 터미널: ["Terminal"], 캘린더: ["Calendar"], 달력: ["캘린더", "Calendar"], 메일: ["Mail"], 사진: ["Photos"],
};

export function createMac({ run = exec, pause = (ms) => new Promise((r) => setTimeout(r, ms)), aliases } = {}) {
  const names = new Map();
  for (const [said, to] of [...Object.entries(ALIASES), ...Object.entries(aliases && typeof aliases === "object" ? aliases : {})]) names.set(norm(said), [to].flat().map(norm).filter(Boolean));

  async function battery() {
    const s = await run("/usr/bin/pmset", ["-g", "batt"]);
    const pct = /(\d+)%/.exec(s)?.[1];
    if (!pct) return /AC Power/.test(s) ? "배터리 없음(전원에 연결해 쓰는 맥)" : null;
    const ac = /AC Power/.test(s), left = /(\d+):(\d+) remaining/.exec(s);
    const mins = left ? Number(left[1]) * 60 + Number(left[2]) : 0;
    const h = Math.floor(mins / 60), m = mins % 60;
    const time = [h ? `${h}시간` : "", m ? `${m}분` : ""].filter(Boolean).join(" ");
    if (!ac) return `배터리 ${pct}%, 충전기 연결 안 됨${time ? `, 약 ${time} 남음` : ", 남은 시간은 아직 계산 중"}`;
    if (/not charging/.test(s)) return `배터리 ${pct}%, 충전기 연결됨(지금은 충전하지 않음)`;
    return `배터리 ${pct}%, 충전기 연결됨${/;\s*charging/.test(s) ? `, 충전 중${time ? `(약 ${time} 뒤 완충)` : ""}` : /charged/.test(s) ? ", 완충" : ""}`;
  }
  async function disk() {
    const row = (await run("/bin/df", ["-k", homedir()])).trim().split("\n").at(-1).split(/\s+/);
    const gb = (k) => Math.round((Number(k) * 1024) / 1e9);
    const total = gb(row[1]), free = gb(row[3]);
    if (!total) return null;
    return `저장 공간 ${total}GB 중 ${free}GB 남음${free < 20 ? " (부족함. 이 사실을 먼저 말할 것)" : ""}`;
  }
  async function memory() {
    const free = /free percentage:\s*(\d+)%/.exec(await run("/usr/bin/memory_pressure", ["-Q"]))?.[1];
    return free ? `메모리 여유 ${free}%${Number(free) < 15 ? " (부족함)" : ""}` : null;
  }
  async function status() {
    const labels = ["배터리", "저장 공간", "메모리"];
    const got = await Promise.all([battery, disk, memory].map((f) => f().catch(() => null)));
    return [...got.map((v, i) => v || `${labels[i]}: 확인하지 못했습니다`), "(지금 값이다. 물은 것만 짧게 말할 것.)"].join("\n");
  }

  async function apps() {
    const s = await run("/usr/bin/lsappinfo", ["visibleProcessList"]);
    return [...s.matchAll(/(ASN:0x[0-9a-f]+-0x[0-9a-f]+)-"([^"]*)"/gi)].map(([, asn, name]) => ({ asn, name: name.normalize("NFC").replace(/_/g, " ") }));
  }
  const frontAsn = async () => /ASN:0x[0-9a-f]+-0x[0-9a-f]+/i.exec(await run("/usr/bin/lsappinfo", ["front"]))?.[0];

  async function front(wanted) {
    try {
      const list = await apps(), said = norm(wanted), n = said.replace(/(브라우저|앱|창)$/, "") || said;
      const menu = list.map((a) => a.name).join(", ") || "없음";
      if (!n) return `지금 창이 있는 앱: ${menu}`;
      const keys = [...new Set([n, ...(names.get(n) || [])])];
      const exact = list.filter((a) => keys.includes(norm(a.name)));
      const hit = exact.length ? exact : list.filter((a) => keys.some((k) => k.length >= 2 && norm(a.name).includes(k)));
      if (!hit.length) return `'${wanted}' 앱은 지금 창이 없어 앞으로 가져오지 못했습니다. 새로 켜지는 않습니다. 지금 창이 있는 앱: ${menu}`;
      if (hit.length > 1) return `'${wanted}'에 맞는 앱이 ${hit.length}개입니다: ${hit.map((a) => a.name).join(", ")}. 어느 것인지 물으세요.`;
      const [app] = hit;
      if ((await frontAsn()) === app.asn) return `${app.name} 창은 이미 맨 앞에 있습니다.`;
      const path = /"?(?:LSBundlePath|bundle ?path)"?="([^"]+)"/i.exec(await run("/usr/bin/lsappinfo", ["info", "-only", "bundlepath", app.asn]))?.[1];
      if (!path?.startsWith("/")) return `${app.name} 앱의 위치를 찾지 못해 앞으로 가져오지 못했습니다.`;
      await run("/usr/bin/open", [path]);
      for (let i = 0; i < 10; i++) {
        await pause(200);
        if ((await frontAsn()) === app.asn) return `${app.name} 창을 맨 앞으로 가져왔습니다. (앱 안의 어느 탭·창인지는 고르지 못한다.)`;
      }
      return `${app.name} 창을 앞으로 가져오라고 했지만 맨 앞이 되었는지 확인하지 못했습니다.`;
    } catch (e) {
      return `하지 못했습니다: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`;
    }
  }
  return { status, front };
}
