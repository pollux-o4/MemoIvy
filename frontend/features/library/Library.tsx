import { SettingsButton } from '../../shared/SettingsButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProgressProvider } from '../../shared/ProgressProvider';
import type { KeyboardEvent } from 'react';
import { WindowHeader } from '../../shared/WindowHeader';
import { Icon } from '../../shared/Icon';
import type { MemoStore } from '../../shared/useMemoivy';
import { CreationMenu } from '../../shared/menu/CreationMenu';
import { NoteCard } from './NoteCard';
import { ProjectSection } from './ProjectSection';
import { libraryPath, orderedLibraryChildren, searchLibraryNotes } from './library_model';
import libraryEmptyIllustration from '../../shared/assets/icons/illustrations/library-empty.svg?url';
import './library.css';
import { t } from '../../shared/i18n';


export function Library({ store, onOpenNote, onOpenCanvas, onCreate, onOpenSettings }: { store: MemoStore; onOpenNote: (id: string) => void; onOpenCanvas: (id?: string) => void; onCreate: (project: boolean) => void; onOpenSettings: () => void }) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'projects' | 'recent'>('projects');
  const [expanded, setExpanded] = useState<string[]>(() => (store.snapshot?.preferences?.expandedProjects as string[] | undefined) ?? []);
  const expandedRef = useRef(expanded);
  const projects = store.notes.filter((note) => note.canvas.project);
  const searching = query.length > 0;
  const flat = searching || mode === 'recent';
  const displayed = useMemo(() => flat ? searchLibraryNotes(store.notes, query) : [], [flat, store.notes, query]);
  const topLevel = useMemo(() => flat ? [] : orderedLibraryChildren(null, store.notes), [flat, store.notes]);

  useEffect(() => {
    const saved = (store.snapshot?.preferences?.expandedProjects as string[] | undefined) ?? [];
    expandedRef.current = saved;
    setExpanded(saved);
  }, [store.snapshot?.preferences?.expandedProjects]);

  const toggleExpanded = (id: string) => {
    const next = expandedRef.current.includes(id) ? expandedRef.current.filter((item) => item !== id) : [...expandedRef.current, id];
    expandedRef.current = next;
    setExpanded(next);
    void store.request('preference', { key: 'expandedProjects', value: next }).catch(() => undefined);
  };
  const create = (project: boolean) => onCreate(project);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const moveTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'projects' : event.key === 'End' ? 'recent' : event.key === 'ArrowRight' ? 'recent' : 'projects';
    setMode(next);
    tabRefs.current[next === 'projects' ? 0 : 1]?.focus();
  };

  return <ProgressProvider notes={store.notes}><div className="library-screen">
    <WindowHeader title="MemoIvy" bridge={store.bridge} onClose={() => store.bridge.windowAction('close')} actions={<><button className="icon-button canvas-launch" title={t('library.openCanvas')} aria-label={t('library.openCanvas')} onClick={() => onOpenCanvas()}><Icon name="canvas"/></button><SettingsButton onClick={onOpenSettings}/><CreationMenu onCreate={create} disabled={store.saving}/></>}/>
    <main className="library-main">
      <label className="search-field"><Icon name="search" size={17}/>{/* biome-ignore lint/a11y/noAutofocus: 목록 창은 검색이 주 진입점이라 열자마자 입력을 받는다. */}<input id="library-search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('library.search')} aria-label={t('library.search')} title={t('library.searchTitle')}/>{query && <button aria-label={t('search.clear')} onClick={() => setQuery('')}><Icon name="close" size={15}/></button>}</label>
      {(searching || store.notes.length > 0) && <div className="count-bar"><span className="count">{searching ? t('search.resultCount', { count: displayed.length }) : `${t('count.notes', { count: store.notes.length })}${projects.length > 0 ? ` · ${t('count.projects', { count: projects.length })}` : ''}`}</span>{!searching && projects.length > 0 && <div className="segmented" role="tablist" aria-label={t('library.view')}><button ref={(element) => { tabRefs.current[0] = element; }} role="tab" tabIndex={mode === 'projects' ? 0 : -1} aria-selected={mode === 'projects'} className={mode === 'projects' ? 'selected' : ''} onClick={() => setMode('projects')} onKeyDown={moveTab}>{t('library.byProject')}</button><button ref={(element) => { tabRefs.current[1] = element; }} role="tab" tabIndex={mode === 'recent' ? 0 : -1} aria-selected={mode === 'recent'} className={mode === 'recent' ? 'selected' : ''} onClick={() => setMode('recent')} onKeyDown={moveTab}>{t('library.recent')}</button></div>}</div>}
      {!store.notes.length && !searching ? <section className="note-list" aria-label={t('nav.library')}><div className="empty-state is-first"><img src={libraryEmptyIllustration} width={96} height={80} alt=""/><strong className="card-title">{t('library.emptyTitle')}</strong><p>{t('library.emptyHint')}</p></div></section> : flat ? <section className="note-list" aria-label={t('nav.library')}>{displayed.length ? displayed.map((note) => <NoteCard key={note.id} note={note} path={searching ? libraryPath(note, store.notes) : []} store={store} onOpenCanvas={onOpenCanvas} onOpen={() => onOpenNote(note.id)}/>) : <div className="empty-state"><strong className="card-title">{t('library.noMatch')}</strong><p>{t('library.noMatchHint')}</p></div>}</section> : <section className="note-list" aria-label={t('library.notesAndProjects')}>{topLevel.map((note) => note.canvas.project ? <ProjectSection key={note.id} project={note} notes={store.notes} store={store} expandedIds={expanded} onToggle={toggleExpanded} onOpenNote={onOpenNote} onOpenCanvas={onOpenCanvas}/> : <NoteCard key={note.id} note={note} path={[]} store={store} onOpen={() => onOpenNote(note.id)}/>)}</section>}
    </main>
  </div></ProgressProvider>;
}
