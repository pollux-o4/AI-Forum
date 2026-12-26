#!/bin/bash
# 내 PC의 AI-Forum을 새 배포판으로 바꾼다(ADR-0031, OPS-007).
# 안정판은 systemd 사용자 타이머가 최신 출시를 보고, 개발용은 deploy-trial.sh가 파일을 실어 와 실행한다.
set -euo pipefail
umask 077

name=${AIFORUM_NAME:-ai-forum}
port=${AIFORUM_PORT:-18090}
source=${AIFORUM_SOURCE:-https://github.com/pollux-o4/AI-Forum/releases/latest/download}
now=${AIFORUM_NOW:-} # 있으면 AI가 답하는 중이어도 바꾸고, 전에 실패한 배포판도 다시 시도한다
cgroups=${AIFORUM_CGROUPS:-/sys/fs/cgroup}
tries=${AIFORUM_TRIES:-20}
app=$HOME/.local/opt/$name
data=$HOME/.local/share/$name
unit=$name.service
health=http://127.0.0.1:$port/api/health

fetch() { curl -fsSL --proto-redir '=https' --max-filesize 67108864 "$@"; }
matches() { printf '%s  %s\n' "$digest" "$1" | sha256sum --check --status -; }

# AI가 답하는 중이면 서비스에 딸린 프로세스가 둘 이상이다.
busy() {
    local group
    group=$(systemctl --user show "$unit" --property ControlGroup --value)
    [[ -n $group && $(wc -l < "$cgroups$group/cgroup.procs") -gt 1 ]]
}

# 데이터 파일을 새로 만든 폴더로 옮겨 적는다. 처음 설치한 곳에는 아직 없다.
save() {
    local file
    rm -rf "$2"
    mkdir "$2"
    for file in "$1"/aiforum.db*; do
        if [[ -f $file ]]; then cp -p "$file" "$2/"; fi
    done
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
latest=$(fetch --max-time 20 "$source/own-pc.sha256?$EPOCHREALTIME" 2>/dev/null) || { echo "배포판을 확인하지 못했다. 다음 차례에 다시 본다"; exit 0; }
[[ $latest =~ ^([0-9a-f]{64})\ \ (aiforum-[A-Za-z0-9._-]+)$ ]] || { echo "배포판 안내의 형식이 다르다" >&2; exit 1; }
digest=${BASH_REMATCH[1]} build=${BASH_REMATCH[2]} next=next-${BASH_REMATCH[1]}
matches aiforum && exit 0
[[ -z $now && -f rejected && $(<rejected) == "$digest" ]] && exit 0

if ! [[ -f $next ]] || ! matches "$next"; then
    rm -f next-*
    fetch --max-time 240 --output "$next" "$source/$build"
    matches "$next" || { rm -f "$next"; echo "$build: 받은 파일이 안내와 다르다" >&2; exit 1; }
fi
if [[ -z $now ]] && busy; then
    echo "$build: AI가 답하는 중이라 끝난 뒤에 바꾼다"
    exit 0
fi

# 멈춘 뒤에 무엇이 실패해도 서비스는 다시 켠다.
trap 'systemctl --user start "$unit"' EXIT
systemctl --user stop "$unit"
save "$data" "$data/before-update"
cp -p aiforum aiforum.prev
chmod 755 "$next"
mv -f "$next" aiforum
if systemctl --user start "$unit" && healthy; then
    rm -f rejected
    echo "$build: 적용했다"
    exit 0
fi

echo "$build: 켜지지 않아 이전 버전으로 되돌린다" >&2
echo "$digest" > rejected
systemctl --user stop "$unit"
systemctl --user reset-failed "$unit" 2>/dev/null || true # 되풀이된 실패로 막힌 시작을 푼다
mv -f aiforum.prev aiforum
save "$data" "$data/failed-update"
rm -f "$data"/aiforum.db*
if [[ -f $data/before-update/aiforum.db ]]; then cp -p "$data"/before-update/aiforum.db* "$data/"; fi
systemctl --user start "$unit"
healthy || echo "이전 버전도 응답하지 않는다" >&2
exit 1
