import { Icon } from '../../../../shared/Icon';
import { t } from '../../../../shared/i18n';

/** 다음 메모 연결 손잡이: 끌어서 새 연결을 시작하고, 현재 연결 수를 보인다. */
export function LinkHandle({ title, count, onConnectStart }: { title: string; count: number; onConnectStart: () => void }) {
  return <div className="canvas-card-link">
    <button title={t('card.linkHint')} aria-label={t('card.linkFrom', { title })} onPointerDown={(event) => { event.stopPropagation(); onConnectStart(); }}>
      <Icon name="link" size={14}/>
    </button>
    <span>{count}</span>
  </div>;
}
