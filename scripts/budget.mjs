// 사용: node scripts/budget.mjs <이름> -- <명령> [인자...]
// 검사 명령을 공용 시간 예산(2분 경고·5분 중단) 안에서 실행한다.
import { runWithBudget } from './lib/time-budget.mjs';

const split = process.argv.indexOf('--');
if (split < 3 || split === process.argv.length - 1) { console.error('사용: node scripts/budget.mjs <이름> -- <명령> [인자...]'); process.exit(2); }
const [command, ...args] = process.argv.slice(split + 1);
process.exit(await runWithBudget(command, args, { label: process.argv[2] }));
