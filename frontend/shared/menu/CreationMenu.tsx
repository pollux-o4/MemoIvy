import { Icon } from '../Icon';
import { MorphMenu } from './MorphMenu';
import { t } from '../i18n';

/** New 버튼: + 가 45° 돌아 닫기가 되는 강조 morph 메뉴. */
export function CreationMenu({ onCreate, disabled = false, projectAllowed = true }: { onCreate: (project: boolean) => void; disabled?: boolean; projectAllowed?: boolean }) {
  return <MorphMenu label={t('create.menu')} title={t('create.menuTitle')} disabled={disabled} className="creation"
    trigger={() => <><span className="morph-turn"><Icon name="plus"/></span><span className="creation-label">New</span></>}
    choices={[
      { key: 'note', icon: 'note', label: t('kind.note'), onSelect: () => onCreate(false) },
      { key: 'project', icon: 'project', label: t('kind.project'), disabled: !projectAllowed, title: projectAllowed ? undefined : t('create.projectLimit'), onSelect: () => onCreate(true) },
    ]}/>;
}
