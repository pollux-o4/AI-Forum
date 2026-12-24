# OPS-005 · Oracle dev 자동 배포

`dev` 푸시의 CI 전체 검사가 통과하면 같은 실행에서 만든 Linux 바이너리를 Oracle에 배포한다. PR·수동 CI·출시는 이 배포를 실행하지 않는다. 상태는 GitHub Actions의 ‘Oracle 배포’와 `https://aiforum.p-oneul.com/api/health`에서 확인한다.

## 접근 권한

- GitHub 환경 `oci-dev`는 `dev` 브랜치만 허용한다. 변수는 `OCI_HOST`, `OCI_USER`, 시크릿은 배포 전용 개인키 `OCI_SSH_KEY`와 관리자 SSH로 지문을 대조한 `OCI_KNOWN_HOSTS`다.
- 서버에서 `scripts/deploy-oracle.sh`를 root 소유, 모드 0755로 `/usr/local/sbin/ai-forum-deploy`에 설치한다. 스크립트 변경 시 관리자가 직접 갱신한다.
- 계정 `ai-forum-deploy`의 키는 `restrict,command="sudo -n /usr/local/sbin/ai-forum-deploy \"$SSH_ORIGINAL_COMMAND\""`로 제한한다. sudoers는 이 프로그램만 허용한다. 키 교체 시 새 키로 인증을 확인한 뒤 이전 배포 키를 제거한다.

## 복구

서비스는 `ai-forum.service`, 데이터는 `/var/lib/ai-forum/aiforum.db`다. 기동 실패 시 이전 바이너리로 자동 복귀한다. 스키마가 바뀌는 배포 전에는 SQLite 백업을 별도 보관한다. 배포 후 문제가 발견되면 원인 커밋을 되돌려 `dev`에 푸시한다.
