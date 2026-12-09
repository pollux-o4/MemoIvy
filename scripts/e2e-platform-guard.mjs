// e2e 플랫폼 가드: OS 전용 실행 파일을 띄우는 테스트는 그 OS에서만 돌도록 skipIf/runIf로 감싸야 한다.
// CI는 Linux·Windows 둘 다에서 같은 e2e를 돌린다. 가드 없는 OS 전용 명령은 다른 OS에서만 깨져 늦게 발견된다.
// 파일당 한 번 훑는다(O(n)): 테스트 선언 위치로 블록을 나누고, 블록 안의 OS 전용 spawn을 선언의 가드와 대조한다.
/** 실행 파일 → 지원 OS. 새 OS 전용 도구를 e2e에서 쓰면 여기에 더한다. */
const PLATFORM_ONLY = Object.freeze({
  pgrep: 'linux', pkill: 'linux', xdotool: 'linux', wmctrl: 'linux', xprop: 'linux', 'xvfb-run': 'linux',
  powershell: 'win32', 'powershell.exe': 'win32', tasklist: 'win32', taskkill: 'win32',
});

const DECLARATION = /^\s*(?:test|it)(\.(?:skipIf|runIf)\([^)]*\))?\(\s*['"`]([^'"`]+)/gm;
const SPAWN = /\b(?:spawn|spawnSync|execFile|execFileSync)\(\s*['"`]([\w.-]+)['"`]/g;

/** 가드 없이 OS 전용 명령을 쓰는 테스트 목록. */
export function unguardedTests(source) {
  const marks = [...source.matchAll(DECLARATION)].map((m) => ({ at: m.index, guard: m[1] ?? '', name: m[2] }));
  const problems = [];
  marks.forEach((mark, i) => {
    const body = source.slice(mark.at, marks[i + 1]?.at ?? source.length);
    for (const [, command] of body.matchAll(SPAWN)) {
      const platform = PLATFORM_ONLY[command];
      if (platform && !mark.guard.includes(platform)) problems.push(`${mark.name}: ${command}는 ${platform} 전용이라 skipIf/runIf로 감싼다`);
    }
  });
  return problems;
}
