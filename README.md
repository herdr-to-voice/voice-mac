# voice-mac

말로 맥의 상태를 묻고 앱 창을 앞으로 가져오는 [herdr-voice-mcp](https://github.com/truth0530/herdr-voice-mcp)(아래 "본체") 추가 모듈입니다.

- `mac_status`: 배터리(몇 %, 충전기 연결, 남은 시간), 저장 공간, 메모리 여유를 말해 줍니다.
- `app_front`: 켜져 있는 앱의 창을 맨 앞으로 가져옵니다. "크롬 창 띄워 줘"처럼 말합니다.

## 필요한 것

- 맥
- 본체 0.16.0 이상

다른 프로그램은 필요 없습니다.

## 연결하기

1. 받습니다.

   ```bash
   git clone https://github.com/herdr-to-voice/voice-mac.git ~/voice-mac
   ```

2. 본체 설정 `~/.config/herdr-voice-mcp/config.json` 에 더합니다. 다른 항목은 그대로 둡니다.

   ```json
   "extensions": ["~/voice-mac"]
   ```

3. 서버를 다시 켭니다.

   ```bash
   launchctl kickstart -k gui/$(id -u)/com.local.herdr-voice-mcp
   ```

4. Claude 의 커넥터에서 도구 목록을 새로고침합니다.

도구가 보이지 않으면 서버 시작 로그의 `추가 모듈` 줄에 까닭이 있습니다. 본체에 같은 이름의 도구가 이미 있으면 본체 것을 쓰고 이 모듈은 붙지 않습니다. 끄려면 `extensions` 에서 이 폴더를 지우고 다시 켭니다. 새 판은 `git -C ~/voice-mac pull` 뒤에 다시 켜면 됩니다.

## 설정 (선택)

```json
"extensionOptions": {
  "mac": {
    "aliases": { "에디터": "Visual Studio Code" },
    "appFront": true
  }
}
```

- `aliases`: 내가 말로 부르는 이름과 실제 앱 이름. 크롬, 사파리, 카톡, 메모장 같은 이름은 이미 들어 있습니다.
- `appFront`: `false` 로 두면 상태 보기만 켭니다.

## 하는 일과 하지 않는 일

- macOS 에 들어 있는 명령(`pmset`, `df`, `memory_pressure`, `lsappinfo`, `open`)만 씁니다.
- 관리자 권한과 자동화 허가를 쓰지 않고, 인터넷에 연결하지 않습니다.
- 꺼진 앱은 켜지 않습니다. 앱을 끄거나 설정을 바꾸지 않습니다.
- 앱 안의 특정 탭이나 창은 고르지 못합니다.

앱 이름을 비우고 부르면 지금 창이 있는 앱의 이름이 음성 비서에게 전달됩니다. 원하지 않으면 `appFront` 를 끄세요.

## 어디까지 확인했나 (2026-12-31)

- **실제 맥에서 확인:** 배터리, 저장 공간, 메모리 읽기, 창이 있는 앱 세기, 앱의 위치 찾기.
- **실제 맥에서 아직 확인하지 않음:** 앱 창을 실제로 앞으로 가져오기(`app_front`), 서버에 꽂아 말로 부르기. 가짜 명령으로 하는 시험만 통과했습니다.

## 꽂기 전에 써 보기

음성 서버를 건드리지 않고 이 맥에서 되는지 봅니다. 읽기만 하고 창은 옮기지 않습니다.

```bash
node scripts/try.mjs
```

## 시험

`npm test` 는 `core.lock.json` 에 적힌 본체를 받아 시험합니다. 가짜 명령으로 돌고 실제 창은 옮기지 않습니다.
