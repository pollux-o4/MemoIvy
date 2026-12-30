import { Icon } from './Icon';
import { t } from './i18n';

export function Disclosure({ expanded, onToggle, targetId, label }: { expanded: boolean; onToggle: () => void; targetId: string; label: string }) {
  return <button className={`disclosure${expanded ? ' is-open' : ''}`} type="button" aria-label={t(expanded ? 'disclosure.collapse' : 'disclosure.expand', { label })} aria-expanded={expanded} aria-controls={targetId} title={t(expanded ? 'disclosure.collapse' : 'disclosure.expand', { label })} onClick={onToggle}><Icon name="chevron" size={18}/></button>;
}
