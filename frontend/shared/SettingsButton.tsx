import { Icon } from './Icon';
import { t } from './i18n';

export function SettingsButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="icon-button" title={t('settings.title')} aria-label={t('settings.title')} onClick={onClick}><Icon name="settings"/></button>;
}
