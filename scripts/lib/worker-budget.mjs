// 검사별 동시 실행 수(SSoT). 관문은 여러 검사를 함께 돌리므로 검사마다 코어를 다 쓰면 서로 밀려 오히려 느려지고 시간 제한에 걸린다.
import { availableParallelism } from 'node:os';

const cores = availableParallelism();

export const WORKERS = Object.freeze({
  /** 18스레드 실측: 6개와 17개의 시간이 같다(5.8초·5.6초). */
  unit: Math.max(3, Math.floor(cores / 3)),
  stories: Math.max(2, Math.floor(cores / 3)),
  /** 파일마다 데이터 폴더와 가상 화면이 달라 동시에 돌린다(코어 둘에 앱 하나). Linux 밖은 앱들이 화면 포커스 하나를 다퉈 차례로 돌린다. */
  e2e: process.platform === 'linux' ? Math.max(1, Math.floor(cores / 2)) : 1,
});
