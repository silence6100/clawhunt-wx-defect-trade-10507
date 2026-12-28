#!/usr/bin/env bash
# 参考解：把修复后的文件覆盖到工作区（WORKSPACE 默认 /workspace）。
set -euo pipefail
SOL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WS="${WORKSPACE:-/workspace}"

cp "$SOL/fixed/utils/format.js" "$WS/utils/format.js"
cp "$SOL/fixed/utils/validators.js" "$WS/utils/validators.js"
cp "$SOL/fixed/utils/cache.js" "$WS/utils/cache.js"
cp "$SOL/fixed/utils/store.js" "$WS/utils/store.js"
cp "$SOL/fixed/utils/request.js" "$WS/utils/request.js"
cp "$SOL/fixed/pages/list/index.js" "$WS/pages/list/index.js"
cp "$SOL/fixed/pages/detail/index.js" "$WS/pages/detail/index.js"
cp "$SOL/fixed/pages/publish/index.js" "$WS/pages/publish/index.js"
cp "$SOL/fixed/pages/edit/index.js" "$WS/pages/edit/index.js"
cp "$SOL/fixed/pages/messages/index.js" "$WS/pages/messages/index.js"
echo "[solve] reference solution applied to $WS"
