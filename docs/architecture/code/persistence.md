# C4 · 저장 코드 탐색

| 관심사 | 탐색 키 |
|---|---|
| 명령·데이터 규칙 | `engine/src/commands.rs`의 `dispatch`, `domain.rs` |
| 읽기·갱신 | `engine/src/sqlite_store` |
| 본문 충돌 재기준 | `frontend/shared/text_write.ts`의 `rebaseRevision` (SAVE-002) |
| 이전 데이터 가져오기 | `sqlite_store/legacy.rs` |

저장·복구 계약은 DATA-001~003, OPS-002로 찾는다.
