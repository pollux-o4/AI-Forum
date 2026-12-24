#!/bin/bash
# Oracle VM에 root 소유로 설치한다. SSH 강제 명령은 SHA-256 한 개와 표준 입력의 바이너리만 받는다.
set -euo pipefail
umask 077
[[ $# == 1 && $1 =~ ^[0-9a-f]{64}$ ]] || exit 64
cd /opt/ai-forum
exec 9>deploy.lock
flock -w 30 9
next=$(mktemp .aiforum.XXXXXX)
trap 'rm -f -- "$next"' EXIT
head -c 67108864 > "$next"
printf '%s  %s\n' "$1" "$next" | sha256sum --check -
chmod 755 "$next"

healthy() {
    for attempt in {1..20}; do
        if systemctl is-active --quiet ai-forum.service &&
           curl -fsS --max-time 2 http://127.0.0.1:18080/api/health 2>/dev/null |
           grep -q '"app":"ai-forum"'; then
            return 0
        fi
        sleep 1
    done
    return 1
}

# 교체 중에는 DB 경로와 다른 서비스에 손대지 않는다.
ln -f aiforum aiforum.previous
mv -f "$next" aiforum
if systemctl restart ai-forum.service && healthy; then
    echo "AI-Forum active: $1"
    exit 0
fi

echo "AI-Forum health check failed, restoring previous binary" >&2
mv -f aiforum.previous aiforum
systemctl restart ai-forum.service
healthy
exit 1
