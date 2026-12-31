// herdr-voice-mcp 추가 모듈: mac_status, app_front. 본체의 extensions 연결 지점(규격 1)으로만 붙는다.
import { createMac, needMac } from "./lib/mac.mjs";

export default {
  api: 1,
  name: "mac",
  // 둘 다 다시 불러도 해가 없다. 이 자리를 모르는 본체(0.16)는 그냥 지나친다.
  tools: { mac_status: {}, app_front: {} },
  register({ server, z, text, options }) {
    needMac();
    const mac = createMac({ aliases: options?.aliases });
    server.registerTool(
      "mac_status",
      { description: "이 맥의 배터리(몇 %, 충전기 연결, 남은 시간), 저장 공간, 메모리 여유를 지금 바로 알려 준다. '배터리 얼마 남았어?', '충전기 꽂혀 있어?', '용량 얼마나 남았어?'에 에이전트를 거치지 말고 사용. 읽기 전용.", inputSchema: {} },
      async () => text(await mac.status())
    );
    if (options?.appFront === false) return;
    server.registerTool(
      "app_front",
      { description: "맥에 켜져 있는 앱의 창을 맨 앞으로 가져온다(에이전트에게 시키지 말 것). '메모 앞으로 가져와', '크롬 창 띄워 줘'에 사용. app: 앱 이름, 비우면 창이 있는 앱 목록. 꺼진 앱은 켜지 않고, 앱 안의 특정 탭은 고르지 못한다. herdr 의 스페이스·탭·칸을 옮기는 도구가 아니다.", inputSchema: {
        app: z.string().max(60).optional(),
      } },
      async ({ app }) => text(await mac.front(app))
    );
  },
};
