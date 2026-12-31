#!/bin/sh
# 画面で使う文字だけを DotGothic16 から抜き出す(文言や曲名を変えたら実行し直す)
#   使い方: tools/font.sh DotGothic16-Regular.ttf   (要 fonttools, brotli)
cd "$(dirname "$0")/.." || exit 1
find src -name '*.ts' -exec cat index.html {} + > /tmp/pikopiko-chars.txt
pyftsubset "$1" --text-file=/tmp/pikopiko-chars.txt --unicodes=U+0020-007E --flavor=woff2 --output-file=src/assets/dotgothic16.woff2
