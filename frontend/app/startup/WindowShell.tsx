import { LibraryPlaceholder } from '../../features/library/LibraryPlaceholder';
import { WindowHeader } from '../../shared/WindowHeader';
import type { DesktopBridge } from '../../shared/engine_contract';
import { t } from '../../shared/i18n';
import type { Screen } from './screens';
import './window_shell.css';

/** 데이터보다 먼저 보이는 창 틀(PERF-003). 창 조작은 바로 되고, 내용은 같은 자리에 들어온다. stalled면 기다리는 중이 아니므로 기다림 표시를 멈춘다. */
export function WindowShell({ screen, bridge, stalled, onClose }: { screen: Screen; bridge: DesktopBridge; stalled: boolean; onClose: () => void }) {
  return <div className={`window-shell${stalled ? ' is-stalled' : ''}`}>
    <WindowHeader title="MemoIvy" bridge={bridge} onClose={onClose}/>
    <div className="shell-body" {...(stalled ? {} : { role: 'status', 'aria-label': t('app.loading') })}>
      {screen === 'library' && <LibraryPlaceholder/>}
      {!stalled && <span className="shell-status" aria-hidden="true">{t('app.loading')}</span>}
    </div>
  </div>;
}
