#!/bin/bash
# 지금 이 폴더의 코드를 내 PC의 개발용 서버에 바로 올린다(ADR-0031, OPS-007).
# --with-data: 안정판 데이터의 사본으로 돌려 본다. 개발용에 있던 데이터는 사라진다.
set -euo pipefail
case ${1:-} in
    "") with_data="" ;;
    --with-data) with_data=1 ;;
    *) echo "쓸 수 있는 것: --with-data" >&2; exit 64 ;;
esac
: "${OWN_PC:?mise.local.toml의 [env]에 OWN_PC를 \"사용자@주소\"로 적는다(OPS-007)}"

box=$(mktemp -d)
trap 'rm -rf "$box"' EXIT
build=aiforum-$(git describe --always --dirty)
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "$box/$build" ./cmd/aiforum
(cd "$box" && sha256sum "$build" > own-pc.sha256)
cp scripts/own-pc/update.sh "$box/"

# 바꾸고, 켜지는지 보고, 안 되면 되돌리는 일은 안정판과 같은 스크립트가 한다.
tar -C "$box" -cz . | ssh -o BatchMode=yes -o ConnectTimeout=10 "$OWN_PC" "with_data=$with_data"'
    set -eu
    box=$(mktemp -d)
    trap "rm -rf \"$box\"" EXIT
    tar -xzC "$box"
    if [ -n "$with_data" ]; then
        share=$HOME/.local/share
        # 안정판은 켜 둔 채 한 시점의 사본을 뜬다.
        python3 -c "import sqlite3, sys; sqlite3.connect(\"file:\" + sys.argv[1] + \"?mode=ro\", uri=True).backup(sqlite3.connect(sys.argv[2]))" \
            "$share/ai-forum/aiforum.db" "$box/copy.db"
        systemctl --user stop ai-forum-dev.service
        rm -f "$share"/ai-forum-dev/aiforum.db*
        mv "$box/copy.db" "$share/ai-forum-dev/aiforum.db"
        systemctl --user start ai-forum-dev.service
        echo "안정판 데이터의 사본을 쓴다"
    fi
    AIFORUM_NAME=ai-forum-dev AIFORUM_PORT=18091 AIFORUM_NOW=1 AIFORUM_SOURCE="file://$box" "$box/update.sh"
'
echo "개발용 서버: $build"
