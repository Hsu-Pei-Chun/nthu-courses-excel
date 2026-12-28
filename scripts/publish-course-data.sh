#!/usr/bin/env bash
# 向清大抓課程資料，內容有變才發布到 course-data 分支。
# 這個分支永遠只有一個 commit（每次覆蓋），避免每天 3 MB 的檔案讓 repo 越來越大。
set -euo pipefail

SOURCE="${SOURCE:-https://www.ccxp.nthu.edu.tw/ccxp/INQUIRE/JH/OPENDATA/open_course_data.json}"
BRANCH=course-data
FILE=open_course_data.json
work=$(mktemp -d)

# --max-time 包含傳輸時間，傳到一半停住也會放棄重來
curl -fsS --max-time 60 --retry 3 --retry-all-errors --retry-delay 5 -o "$work/$FILE" "$SOURCE"
count=$(jq -e 'if type == "array" and length > 0 then length else error("不是課程陣列") end' "$work/$FILE")

blob=$(git hash-object -w "$work/$FILE")
if git fetch -q --depth=1 origin "$BRANCH" 2>/dev/null && [ "$(git rev-parse "FETCH_HEAD:$FILE")" = "$blob" ]; then
  echo "資料沒有變（$count 筆）"
  exit 0
fi
tree=$(printf '100644 blob %s\t%s\n' "$blob" "$FILE" | git mktree)
commit=$(git commit-tree "$tree" -m "課程資料 $(TZ=Asia/Taipei date '+%F %H:%M')（$count 筆）")
git push -q --force origin "$commit:refs/heads/$BRANCH"
echo "已發布 $count 筆"
