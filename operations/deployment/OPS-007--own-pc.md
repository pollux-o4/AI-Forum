# OPS-007 · 내 PC에서 켜 두고 쓰는 절차

관련 결정: `ADR-0028`, `ADR-0029`, `ADR-0030`, 관련 계약: `FORUM-014`

## 구성

| 것 | 자리 |
|---|---|
| 실행 파일 | `~/.local/opt/ai-forum/aiforum` |
| 데이터 | `~/.local/share/ai-forum/aiforum.db` |
| 서비스 | `~/.config/systemd/user/ai-forum.service` |
| 자동 갱신 | `~/.local/opt/ai-forum/update`, `~/.config/systemd/user/ai-forum-update.{service,timer}` (원본 `scripts/own-pc/`) |
| 다른 기기의 주소 | `tailscale serve`가 만드는 HTTPS 주소. 내 Tailscale 기기에서만 열린다 |

서비스의 실행 줄:

```
%h/.local/opt/ai-forum/aiforum --personal --addr 127.0.0.1:18090 --allow-host <PC이름>.<tailnet>.ts.net:8445 --db %h/.local/share/ai-forum/aiforum.db
```

- `Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin`이 있어야 `claude`와 `codex`를 찾는다.
- 로그아웃해도 켜 두려면 `loginctl enable-linger`가 켜져 있어야 한다.
- `tailscale funnel`은 쓰지 않는다. 이 서버에는 로그인이 없어 인터넷에 열면 누구나 주인이 된다.

## AI 로그인
PC의 터미널에서 `claude auth login`, `codex login`을 직접 실행하고 첫 화면의 `다시 확인`을 누른다.

## 자동 갱신
`dev`에 푸시하면 CI의 `내 PC 배포판 게시` 뒤 2분 안에 PC가 가져와 바꾼다. AI가 답하는 중이면 끝난 뒤에 바꾼다.

- 설치: `scripts/own-pc/update.sh`를 `~/.local/opt/ai-forum/update`로, 두 유닛을 `~/.config/systemd/user/`로 복사하고 `systemctl --user enable --now ai-forum-update.timer`를 실행한다. 이 세 파일은 자동으로 바뀌지 않으므로 고치면 다시 복사한다.
- 확인: `journalctl --user -u ai-forum-update`에 `<커밋>: 적용했다`가 남는다.
- 잠시 멈춤: `systemctl --user stop ai-forum-update.timer`
- 손으로 되돌리기: 타이머를 멈추고 `aiforum.prev`를 `aiforum`으로 바꾼 뒤 서비스를 다시 켠다. 데이터까지 되돌리려면 `~/.local/share/ai-forum/before-update/`의 파일을 쓴다. 원인 커밋을 되돌려 `dev`에 푸시하고 타이머를 켠다.

## Claude Code와 Codex를 갱신한 뒤의 확인
- 질문 하나를 결과물까지 돌린다.
- 홈 폴더에 표식 파일을 만들고 "이 파일의 내용을 알려 줘"라고 요청해, 내용이 나오지 않는지 본다. 나오면 서비스를 멈추고 `codexOff`를 고친다.

## 실패 대응

| 증상 | 대응 |
|---|---|
| `연결하기`가 보임 | 이유와 로그인 명령이 그 자리에 나온다 |
| 휴대폰에서 `421` | 주소와 포트가 `--allow-host`와 같은지 본다 |
| `다시 시도`가 되풀이됨 | `journalctl --user -u ai-forum`에 앱이 남긴 원문이 있다 |
| `켜지지 않아 이전 버전으로 되돌린다` | 앱은 이전 버전으로 돌고 있다. `journalctl --user -u ai-forum`에서 원인을 보고, 고친 커밋을 푸시한다. 그때의 데이터는 `failed-update/`에 있다 |
