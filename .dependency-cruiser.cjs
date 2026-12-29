/** 모듈 경계: app → features → shared, desktop은 화면 코드를 모르고 main 조합 루트 아래 협력·정책 계층을 분리한다. */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'shared-is-leaf', comment: 'shared는 기능·앱을 모른다', severity: 'error', from: { path: '^frontend/shared' }, to: { path: '^frontend/(features|app)' } },
    { name: 'features-are-isolated', comment: '기능끼리는 shared를 통해서만 공유한다', severity: 'error', from: { path: '^frontend/features/([^/]+)/' }, to: { path: '^frontend/features/', pathNot: '^frontend/features/$1/' } },
    { name: 'features-not-app', severity: 'error', from: { path: '^frontend/features' }, to: { path: '^frontend/app' } },
    { name: 'design-is-docs-only', comment: '온보딩·기초 페이지는 앱 코드가 불러오지 않는다', severity: 'error', from: { path: '^frontend/(app|features|shared)' }, to: { path: '^frontend/design' } },
    { name: 'desktop-not-frontend', comment: 'Electron은 화면 코드를 직접 불러오지 않는다', severity: 'error', from: { path: '^desktop' }, to: { path: '^frontend' } },
    { name: 'desktop-main-is-root', comment: '조합 루트 main.cjs는 다른 desktop 모듈이 역참조하지 않는다', severity: 'error', from: { path: '^desktop/', pathNot: '^desktop/main\\.cjs$' }, to: { path: '^desktop/main\\.cjs$' } },
    { name: 'desktop-collaborators-isolated', comment: '엔진 실행·창 관리·IPC 라우터는 main.cjs 조합으로만 연결한다', severity: 'error', from: { path: '^desktop/(engine_runtime|window_manager|ipc_router|pin_host_client|pin_migration|pin_host_role)\\.cjs$' }, to: { path: '^desktop/(engine_runtime|window_manager|ipc_router|pin_host_client|pin_migration|pin_host_role)\\.cjs$' } },
    { name: 'desktop-spawn-at-root', comment: '자식 프로세스는 조합 루트(고정 창 호스트)와 엔진 전송만 띄운다. 숨은 프로세스 증가를 막는다', severity: 'error', from: { path: '^desktop/', pathNot: ['^desktop/(main|engine_transport)\\.cjs$', '\\.test\\.cjs$'] }, to: { path: '^(node:)?child_process$', dependencyTypes: ['core'] } },
    { name: 'desktop-policies-are-leaf', comment: '순수 정책·전송 모듈은 상위 조율 모듈을 모른다', severity: 'error', from: { path: '^desktop/(data_paths|external_links|ipc_validation|window_chrome|window_policy|window_locator|window_veil|x11_pointer_probe|engine_transport|engine_requests|peer_channel|remote_engine|display_server|app_context)\\.cjs$' }, to: { path: '^desktop/(main|engine_runtime|window_manager|ipc_router|pin_host_client|pin_migration|pin_host_role)\\.cjs$' } },
    { name: 'desktop-preload-is-isolated', comment: 'preload는 내부 desktop 모듈을 직접 불러오지 않는다', severity: 'error', from: { path: '^desktop/preload\\.cjs$' }, to: { path: '^desktop/' } },
    { name: 'no-orphans', severity: 'warn', from: { orphan: true, pathNot: ['\\.d\\.ts$', '(^|/)\\.[^/]+', '\\.(stories|test|e2e)\\.tsx?$', '\\.test\\.cjs$', '^desktop/preload\\.cjs$', '^tools/', '^e2e/', 'vite\\.config|vitest\\.config'] }, to: {} },
    { name: 'not-to-unresolvable', severity: 'error', from: {}, to: { couldNotResolve: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^(node_modules|target|engine|src|frontend/dist|storybook-static)' },
    tsConfig: { fileName: 'tsconfig.json' },
    parser: 'swc', // typescript@7 API는 dependency-cruiser가 읽지 못한다
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
