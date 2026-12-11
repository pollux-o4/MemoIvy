import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../shared/Icon';
import { Segmented } from '../../shared/Segmented';
import { ShortcutKeys } from '../../shared/ShortcutKeys';
import type { HelpTopic } from '../../shared/helpTopic';
import { HelpTopicContent } from './HelpTopicContent';
import { searchHelp, TOPIC_OPTIONS } from './helpSearch';
import { t } from '../../shared/i18n';

export function HelpContent({ topic, onTopicChange }: { topic: HelpTopic; onTopicChange: (topic: HelpTopic) => void }) {
  const [query, setQuery] = useState('');
  const [demoTopic, setDemoTopic] = useState<HelpTopic | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const searching = Boolean(query.trim());
  const results = searching ? searchHelp(query) : [];
  // biome-ignore lint/correctness/useExhaustiveDependencies: 새 결과나 탭 본문은 맨 위에서 읽는다.
  useLayoutEffect(() => { if (scrollArea.current) scrollArea.current.scrollTop = 0; }, [query, topic]);
  const changeQuery = (next: string) => { setDemoTopic(null); setQuery(next); };
  const clearSearch = () => { changeQuery(''); searchInput.current?.focus(); };
  return <div className="help-sheet">
    <div className="help-search">
      <Icon name="search" size={16}/>
      <input ref={searchInput} aria-label={t('help.search')} value={query} placeholder={t('help.searchPlaceholder')}
        onChange={(event) => changeQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Escape' && query) { event.preventDefault(); clearSearch(); }
        }}/>
      {query && <button type="button" className="icon-button" aria-label={t('search.clearQuery')} onClick={clearSearch}><Icon name="close" size={14}/></button>}
    </div>
    {!searching && <Segmented name={t('help.topic')} className="help-topics" value={topic} onChange={(next) => { if (next !== topic) setDemoTopic(null); onTopicChange(next); }} options={TOPIC_OPTIONS}/>}
    <div className="help-content" ref={scrollArea}>
      {searching && <section className="help-results help-appear" aria-label={t('search.results')}>
        <p role="status" className="help-section">{results.length ? t('search.resultCount', { count: results.length }) : t('search.noResults')}</p>
        <ul>{results.map(({ topic: resultTopic, label, meaning, syntax, keys }) => <li key={`${resultTopic}-${meaning}`} className="help-result">
          <span className="help-result-topic">{label}</span>
          <span>{meaning}</span>
          {syntax && <code className="help-syntax">{syntax}</code>}
          <ShortcutKeys keys={keys}/>
        </li>)}</ul>
      </section>}
      <HelpTopicContent key={topic} topic={topic} searching={searching} demoReady={demoTopic === topic} onDemoMove={() => setDemoTopic(topic)}/>
    </div>
  </div>;
}
