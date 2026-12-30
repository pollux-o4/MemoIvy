import { Icon } from '../../../shared/Icon';
import { t } from '../../../shared/i18n';

/** 빈 캔버스 안내와 첫 메모 만들기. */
export function CanvasEmpty({ onCreate }: { onCreate: () => void }) {
  return <div className="canvas-empty">
    <div className="empty-mark"><Icon name="canvas"/></div>
    <h2>{t('canvas.emptyTitle')}</h2>
    <p>{t('canvas.emptyHint')}</p>
    <button className="primary-button" onClick={onCreate}><Icon name="plus"/> {t('help.newNote')}</button>
  </div>;
}
