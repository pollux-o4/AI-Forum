# OPS-006 · Oracle 공개 서버 운영

관련 결정: `ADR-0028`, `ADR-0018`, `ADR-0024`

개인용 전환으로 닫을 예정인 서버다. 닫기 전까지 아래 절차를 따른다.

## 배포

`dev` 푸시의 CI 전체 검사가 통과하면 같은 실행에서 만든 Linux 바이너리를 Oracle에 배포한다. PR·수동 CI·출시는 이 배포를 실행하지 않는다. 상태는 GitHub Actions의 ‘Oracle 배포’와 `https://aiforum.p-oneul.com/api/health`에서 확인한다.

## 접근 권한

- GitHub 환경 `oci-dev`는 `dev` 브랜치만 허용한다. 변수는 `OCI_HOST`, `OCI_USER`, 시크릿은 배포 전용 개인키 `OCI_SSH_KEY`와 관리자 SSH로 지문을 대조한 `OCI_KNOWN_HOSTS`다.
- 서버에서 `scripts/deploy-oracle.sh`를 root 소유, 모드 0755로 `/usr/local/sbin/ai-forum-deploy`에 설치한다. 스크립트 변경 시 관리자가 직접 갱신한다.
- 계정 `ai-forum-deploy`의 키는 `restrict,command="sudo -n /usr/local/sbin/ai-forum-deploy \"$SSH_ORIGINAL_COMMAND\""`로 제한한다. sudoers는 이 프로그램만 허용한다. 키 교체 시 새 키로 인증을 확인한 뒤 이전 배포 키를 제거한다.

## 서버 설정

값은 서버에서 root만 읽는 환경 파일에 두고 `ai-forum.service`에 연결한다. 현재 연결은 `systemctl cat ai-forum.service`로 확인하고, 바꾼 뒤 서비스를 다시 시작한다.

| 환경 변수 | 없으면 |
|---|---|
| `AIFORUM_SUPABASE_URL`, `AIFORUM_SUPABASE_KEY` | 로그인 단추가 보이지 않음 |
| `AIFORUM_SUPABASE_SECRET_KEY` | 삭제한 계정의 사용자 정보가 Supabase에 남아 키를 넣을 때까지 대기함 |
| `AIFORUM_KAKAO_ADMIN_KEY` | 카카오로 로그인한 사람의 정보가 위와 같이 대기함 |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` 중 1개 이상 | 예시 대본만 나옴 |
| `AIFORUM_CLIENT_IP_HEADER=X-Real-IP` | 모든 방문자가 한 명의 몫을 나눠 씀 |

- nginx는 `proxy_set_header X-Real-IP $remote_addr;`로 방문자가 보낸 값을 덮어쓴다. 앱 포트는 밖에서 닿지 않아야 한다.
- 확인: `/api/account`의 `hosted`가 `true`이고 `sign_in`에 `kakao`, `google`이 있다.

## 로그인

1. Supabase Authentication의 URL Configuration에서 Site URL은 `https://aiforum.p-oneul.com`, Redirect URL은 `https://aiforum.p-oneul.com/api/auth/callback`으로 등록한다.
2. Google·Kakao provider를 켜고, 각 콘솔의 콜백 주소로 `https://<프로젝트>.supabase.co/auth/v1/callback`을 등록한다.
3. 카카오는 REST API 키와 카카오 로그인용 Client Secret을 등록하고 닉네임을 선택 동의로 설정한다. Supabase Kakao에서 `Allow users without an email`을 켠다.
4. 확인: 공개 주소에서 카카오·Google 로그인이 끝나고 새로고침해도 유지된다.

## 계정 삭제

1. Supabase의 API Keys에서 이 서버만 쓰는 Secret key를 만들어 `AIFORUM_SUPABASE_SECRET_KEY`에 넣는다.
2. 카카오 디벨로퍼스에서 로그인에 쓰는 앱의 어드민 키를 `AIFORUM_KAKAO_ADMIN_KEY`에 넣는다.
3. 확인: 시험 계정을 삭제하면 1분 안에 Supabase의 Users에서 사라지고, 카카오계정의 연결된 서비스에서도 사라진다.
4. 실패하면 로그에 `remove identities, will retry`가 10분마다 남는다. 원인을 고치면 저절로 이어서 지운다.

## 복구

서비스는 `ai-forum.service`, 데이터는 `/var/lib/ai-forum/aiforum.db`다. 기동 실패 시 이전 바이너리로 자동 복귀한다. 스키마가 바뀌는 배포 전에는 SQLite 백업을 별도 보관한다. 백업으로 되돌리면 그 뒤에 삭제한 계정이 되살아나므로 다시 지운다. 배포 후 문제가 발견되면 원인 커밋을 되돌려 `dev`에 푸시한다.
