import { Icon } from '../../../../shared/Icon';
import { ALIGN_GROUPS, type AlignGroup } from '../../model/alignment_actions';
import { t } from '../../../../shared/i18n';

/** 첫 면: 선택 수, 묶음 입구, 바로 실행할 일. 묶음 안 동작은 여기서 그리지 않는다. */
export function RootFace({ count, returned, onOpen, onDelete, onGroup, onLift }: {
  count: number; returned: boolean; onOpen: (id: AlignGroup['id']) => void; onDelete: () => void; onGroup: () => void; onLift?: () => void;
}) {
  return <div className="alignment-face" data-dir={returned ? 'out' : undefined}>
    <span className="alignment-count">{t('align.selected', { count })}</span>
    {ALIGN_GROUPS.map((group) => <button key={group.id} className="alignment-group" data-group={group.id} title={t('align.groupTools', { label: group.label })} onClick={() => onOpen(group.id)}>
      <Icon name={group.icon} size={15}/><span>{group.label}</span><Icon name="chevronRight" size={12}/>
    </button>)}
    <i/>
    <button title={t('canvas.groupTitle')} aria-label={t('canvas.group')} onClick={onGroup}><Icon name="project" size={15}/></button>
    {onLift && <button title={t('canvas.liftTitle')} aria-label={t('canvas.liftOut')} onClick={onLift}><Icon name="up" size={15}/></button>}
    <button className="danger" title={t('canvas.deleteSelectedTitle')} aria-label={t('help.deleteSelected')} onClick={onDelete}><Icon name="trash" size={15}/></button>
  </div>;
}
