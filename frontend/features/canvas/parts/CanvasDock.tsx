import { Icon } from '../../../shared/Icon';
import { useSaveLabel } from '../../../shared/useSaveLabel';
import { t } from '../../../shared/i18n';

export function CanvasDock({ count, links, zoom, saving, error, canUndo, canRedo, onUndo, onRedo, onZoom, onFit, onReset, onHelp }: {
  count: number; links: number; zoom: number; saving: boolean; error: unknown; canUndo: boolean; canRedo: boolean;
  onUndo: () => void; onRedo: () => void; onZoom: (direction: -1 | 1) => void; onFit: () => void; onReset: () => void; onHelp: () => void;
}) {
  const saveLabel = useSaveLabel(saving);
  const status = error ? t('save.failedShort') : saveLabel;
  const percent = `${Math.round(zoom * 100)}%`;
  return <footer className="canvas-dock floating">
    <button aria-label={t('canvas.undo')} title={t('canvas.undoTitle')} onClick={onUndo} disabled={!canUndo}><Icon name="undo"/></button>
    <button aria-label={t('help.redo')} title={t('canvas.redoTitle')} onClick={onRedo} disabled={!canRedo}><Icon name="redo"/></button>
    <i/>
    <button aria-label={t('canvas.zoomOut')} title={t('canvas.zoomOutTitle')} onClick={() => onZoom(-1)}><Icon name="zoomOut"/></button>
    <button className="zoom-value" title={t('canvas.actualSizeTitle')} aria-label={t('canvas.zoomValue', { percent })} onClick={onReset}>{percent}</button>
    <button aria-label={t('canvas.zoomIn')} title={t('canvas.zoomInTitle')} onClick={() => onZoom(1)}><Icon name="zoomIn"/></button>
    <button className="canvas-fit-button" title={t('canvas.fitTitle')} aria-label={t('canvas.fit')} onClick={onFit}><Icon name="fit"/></button>
    <i/>
    <button className="canvas-help-button" title={t('canvas.help')} aria-label={t('canvas.help')} onClick={onHelp}><Icon name="help"/></button>
    <span className="canvas-summary">{t('canvas.summary', { count, links })}</span>
    <span className={`canvas-status${error ? ' failed' : ''}`}>{status}</span>
  </footer>;
}
