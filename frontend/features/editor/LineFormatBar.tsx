import { Icon } from '../../shared/Icon';
import { FORMATS, type FormatId, formatTitle, LINE_FORMATS } from '../../shared/markdown/format_commands';
import { t } from '../../shared/i18n';

/** 편집 창 하단 상태 줄의 줄 서식. 선택 없이 커서 줄에 걸고, 커서 줄의 서식은 눌린 상태로 보인다. */
export function LineFormatBar({ active, onFormat }: { active: ReadonlySet<FormatId>; onFormat: (id: FormatId) => void }) {
  return <div className="line-format-bar" role="toolbar" aria-label={t('format.lineToolbar')}>
    {LINE_FORMATS.map((id) => <button key={id} type="button" className="icon-button" title={formatTitle(id)} aria-label={FORMATS[id].label} aria-pressed={active.has(id)}
      // 편집기 포커스를 지켜 누른 뒤 바로 이어 쓸 수 있게 한다.
      onMouseDown={(event) => event.preventDefault()} onClick={() => onFormat(id)}><Icon name={FORMATS[id].icon} size={16}/></button>)}
  </div>;
}
