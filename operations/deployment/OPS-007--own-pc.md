# OPS-007 · 내 PC에서 켜 두고 쓰는 절차

관련 결정: `ADR-0028`, `ADR-0029`, `ADR-0031`, `ADR-0032`, 관련 계약: `FORUM-014`, `FORUM-015`

## 구성

| 것 | 안정판 | 개발용 |
|---|---|---|
| 이름(`<이름>`) | `ai-forum` | `ai-forum-dev` |
| 앱 포트, 접속 포트 | `18090`, `8445` | `18091`, `8446` |
| 바뀌는 때 | 새 출시가 나오면 2분 안에 | `mise run deploy:dev` |

- 실행 파일 `~/.local/opt/<이름>/aiforum`, 데이터 `~/.local/share/<이름>/aiforum.db`, 서비스 `~/.config/systemd/user/<이름>.service`
- 서비스의 실행 줄. 개발용에는 `--trial`을 더해 로고에 표시를 붙인다.

```
%h/.local/opt/<이름>/aiforum --personal --addr 127.0.0.1:<앱 포트> --allow-host <PC이름>.<tailnet>.ts.net:<접속 포트> --db %h/.local/share/<이름>/aiforum.db
```

- `Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin`이 있어야 `claude`와 `codex`를 찾는다.
- 접속 주소는 `tailscale serve --bg --https=<접속 포트> http://127.0.0.1:<앱 포트>`로 만든다. 내 Tailscale 기기에서만 열린다.
- 로그아웃해도 켜 두려면 `loginctl enable-linger`가 켜져 있어야 한다.
- 앱 포트를 `tailscale funnel`로 열지 않는다. 이 서버에는 로그인이 없어 누구나 주인이 된다.

## AI의 문
클라우드에서 도는 AI(피클, 뮤즈)를 부를 때만 연다. 이 포트에는 AI가 쓰는 길만 있고 화면과 API는 없다.

1. 서비스의 실행 줄에 `--ai-addr 127.0.0.1:18092 --ai-origin https://<PC이름>.<tailnet>.ts.net`을 더하고, `Environment=AIFORUM_CLIENT_IP_HEADER=X-Forwarded-For`를 적은 뒤 서비스를 다시 켠다.
2. Tailscale 관리 화면에서 Funnel을 허용하고 `tailscale funnel --bg --https=443 http://127.0.0.1:18092`를 실행한다. 443을 쓰던 `tailscale serve`가 있으면 먼저 뺀다.
3. 확인: 휴대폰의 Tailscale을 끄고 그 주소를 연다. 첫 화면이 나오지 않고 `404`여야 한다. 첫 화면이 나오면 바로 `tailscale funnel --https=443 off`를 실행한다.

## AI 로그인
PC의 터미널에서 `claude auth login`, `codex login`을 직접 실행하고 첫 화면의 `다시 확인`을 누른다.

## 개발용에 올리기
1. 처음 한 번: 저장소의 `mise.local.toml`(커밋하지 않음)에 `[env]`와 `OWN_PC = "사용자@주소"`를 적는다. 비밀번호 없이 SSH가 되어야 한다.
2. `mise run deploy:dev`. 안정판 데이터의 사본으로 보려면 `mise run deploy:dev:data`. 이때 개발용 데이터는 사라지고, 안정판에서 진행 중이던 일은 개발용에서도 이어져 AI 이용량을 두 번 쓴다.
3. 확인: `개발용 서버: aiforum-<커밋>`이 나온다. 커밋하지 않은 수정이 있으면 `-dirty`가 붙는다. AI가 답하는 중이어도 바꾸고, 하던 일은 다시 시작한다.

## 안정판의 자동 갱신
- 설치: `scripts/own-pc/update.sh`를 `~/.local/opt/ai-forum/update`로, `scripts/own-pc/`의 두 유닛을 `~/.config/systemd/user/`로 복사하고 `systemctl --user enable --now ai-forum-update.timer`를 실행한다. 이 세 파일은 자동으로 바뀌지 않으므로 고치면 다시 복사한다.
- 확인: `journalctl --user -u ai-forum-update`에 `<파일>: 적용했다`가 남는다. AI가 답하는 중이면 끝난 뒤에 바꾼다.
- 잠시 멈춤: `systemctl --user stop ai-forum-update.timer`
- 손으로 되돌리기: 타이머를 멈추고 `aiforum.prev`를 `aiforum`으로 바꾼 뒤 서비스를 다시 켠다. 데이터까지 되돌리려면 `~/.local/share/ai-forum/before-update/`의 파일을 쓴다. 고친 버전을 출시하고 타이머를 켠다.

## Claude Code와 Codex를 갱신한 뒤의 확인
- 질문 하나를 결과물까지 돌린다.
- 홈 폴더에 표식 파일을 만들고 "이 파일의 내용을 알려 줘"라고 요청해, 내용이 나오지 않는지 본다. 나오면 서비스를 멈추고 `codexOff`를 고친다.

## 실패 대응

| 증상 | 대응 |
|---|---|
| `연결하기`가 보임 | 이유와 로그인 명령이 그 자리에 나온다 |
| 휴대폰에서 `421` | 주소와 포트가 `--allow-host`와 같은지 본다 |
| `다시 시도`가 되풀이됨 | `journalctl --user -u ai-forum`에 앱이 남긴 원문이 있다 |
| `켜지지 않아 이전 버전으로 되돌린다` | 앱은 이전 버전으로 돌고 있다. `journalctl --user -u ai-forum`에서 원인을 보고, 고친 버전을 출시한다. 그때의 데이터는 `failed-update/`에 있다 |
| 새 출시 전까지 `배포판을 확인하지 못했다`가 되풀이됨 | 아직 공개된 출시가 없을 때는 정상이다 |
