#!/bin/bash
# 내 PC가 CI를 통과한 배포판을 스스로 가져와 바꾼다(ADR-0030, OPS-007). systemd 사용자 타이머가 실행한다.
set -euo pipefail
umask 077

app=${AIFORUM_APP:-$HOME/.local/opt/ai-forum}
data=${AIFORUM_DATA:-$HOME/.local/share/ai-forum}
source=${AIFORUM_SOURCE:-https://github.com/pollux-o4/AI-Forum/releases/download/own-pc}
health=${AIFORUM_HEALTH:-http://127.0.0.1:18090/api/health}
cgroups=${AIFORUM_CGROUPS:-/sys/fs/cgroup}
tries=${AIFORUM_TRIES:-20}
unit=ai-forum.service

fetch() { curl -fsSL --proto-redir '=https' --max-filesize 67108864 "$@"; }
matches() { printf '%s  %s\n' "$digest" "$1" | sha256sum --check --status -; }

# AI가 답하는 중이면 서비스에 딸린 프로세스가 둘 이상이다.
busy() {
    local group
    group=$(systemctl --user show "$unit" --property ControlGroup --value)
    [[ -n $group && $(wc -l < "$cgroups$group/cgroup.procs") -gt 1 ]]
}

healthy() {
    local attempt
    for ((attempt = 1; ; attempt++)); do
        [[ $(fetch --max-time 2 "$health" 2>/dev/null) == *'"app":"ai-forum"'* ]] && return 0
        ((attempt < tries)) || return 1
        sleep 1
    done
}

cd "$app"
exec 9>update.lock
flock -n 9 || exit 0

# GitHub은 같은 주소의 옛 응답을 먼저 내주므로 매번 다른 주소로 묻는다.
latest=$(fetch --max-time 20 "$source/latest?$EPOCHREALTIME" 2>/dev/null) || { echo "배포판을 확인하지 못했다. 다음 차례에 다시 본다"; exit 0; }
[[ $latest =~ ^([0-9a-f]{64})\ ([0-9a-f]{40})$ ]] || { echo "배포판 안내의 형식이 다르다" >&2; exit 1; }
digest=${BASH_REMATCH[1]} commit=${BASH_REMATCH[2]} next=next-${BASH_REMATCH[1]}
matches aiforum && exit 0
[[ -f rejected && $(<rejected) == "$digest" ]] && exit 0

if ! [[ -f $next ]] || ! matches "$next"; then
    rm -f next-*
    fetch --max-time 240 --output "$next" "$source/aiforum-$commit"
    matches "$next" || { rm -f "$next"; echo "$commit: 받은 파일이 안내와 다르다" >&2; exit 1; }
fi
if busy; then
    echo "$commit: AI가 답하는 중이라 끝난 뒤에 바꾼다"
    exit 0
fi

# 멈춘 뒤에 무엇이 실패해도 서비스는 다시 켠다.
trap 'systemctl --user start "$unit"' EXIT
systemctl --user stop "$unit"
rm -rf "$data/before-update"
mkdir "$data/before-update"
cp -p "$data"/aiforum.db* "$data/before-update/"
cp -p aiforum aiforum.prev
chmod 755 "$next"
mv -f "$next" aiforum
if systemctl --user start "$unit" && healthy; then
    rm -f rejected
    echo "$commit: 적용했다"
    exit 0
fi

echo "$commit: 켜지지 않아 이전 버전으로 되돌린다" >&2
echo "$digest" > rejected
systemctl --user stop "$unit"
systemctl --user reset-failed "$unit" 2>/dev/null || true # 되풀이된 실패로 막힌 시작을 푼다
mv -f aiforum.prev aiforum
rm -rf "$data/failed-update"
mkdir "$data/failed-update"
mv "$data"/aiforum.db* "$data/failed-update/"
cp -p "$data"/before-update/aiforum.db* "$data/"
systemctl --user start "$unit"
healthy || echo "이전 버전도 응답하지 않는다" >&2
exit 1
