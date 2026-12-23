# OPS-004 · Fly.io 및 Supabase 배포 운영 절차

## 선행 조건
- Fly.io 가입 및 결제 카드 등록.
- 확인: `flyctl auth whoami`가 계정 이메일을 출력한다.

## 실행 절차
1. **도구 설치 및 초기 배포**
   - `mise install` 실행 후 `mise use -g flyctl`로 `flyctl`을 설치한다(CI가 무거워지지 않도록 `mise.toml`의 `tools`에는 넣지 않는다).
   - `mise run deploy:setup`을 실행해 앱(`nrt`), 볼륨(`data`, 1GB), Supabase 시크릿, 첫 배포, GitHub 자동 배포(`FLY_API_TOKEN`, `FLY_APP`)를 순서대로 설정한다.
   - 확인: `https://<앱>.fly.dev/api/health`가 HTTP `200`을 반환한다.

2. **Supabase 로그인 설정 (선택)**
   - Supabase 프로젝트를 서울 지역으로 생성한다.
   - Authentication의 URL Configuration에서 Site URL과 Redirect URL에 `https://<앱>.fly.dev/api/auth/callback`을 등록한다.
   - Google·Kakao provider를 켜고, 각 콘솔의 콜백 주소로 `https://<프로젝트>.supabase.co/auth/v1/callback`을 등록한다(카카오는 REST API 키=Client ID, Client Secret, 동의 항목에 이메일 포함).
   - 확인: 앱 화면에 로그인 단추가 나타나고 카카오·Google 로그인이 완료된다.

3. **내 도메인 연결 (선택)**
   - Cloudflare DNS만 사용하고 프록시는 끈(DNS only) 상태로 Fly가 안내하는 레코드를 등록한다.
   - 확인: `flyctl certs show <도메인>`이 발급 완료 상태를 표시한다.

4. **되돌리기**
   - `flyctl releases --app <앱>`으로 이전 이미지 버전을 확인하고 `flyctl deploy --app <앱> --image <이미지>`로 되돌린다.
   - 확인: `https://<앱>.fly.dev/api/health`가 `200`이고 이전 버전이 실행 중이다.

5. **백업 확인 및 복구**
   - `flyctl volumes snapshots list <볼륨ID> --app <앱>`으로 14일 보관 스냅숏을 확인한다.
   - 복구 시 `flyctl volumes create data --app <앱> --region nrt --snapshot-id <스냅숏ID>`로 새 볼륨을 만든다.
   - 확인: 스냅숏 목록에 최근 24시간 이내 항목이 존재한다.
