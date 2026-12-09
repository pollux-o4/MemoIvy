#!/usr/bin/env bash
# 로컬에 없을 수 있는 보조 검사 도구: CI(CI 환경 변수)에서는 필수, 로컬에서는 설치 안내 후 건너뛴다.
# 사용법: optional-tool.sh <실행 파일> <명령...>
set -euo pipefail
tool="$1"; shift
if command -v "$tool" >/dev/null 2>&1; then exec "$@"; fi
if [ -n "${CI:-}" ]; then echo "필수 검사 도구가 없다: $tool" >&2; exit 1; fi
echo "건너뜀: $tool 미설치(CI에서 검사한다). 설치: cargo install $tool" >&2
