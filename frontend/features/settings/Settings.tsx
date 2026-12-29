import { useState } from 'react';
import { version } from '../../../package.json';
import { Segmented, type SegmentedOption } from '../../shared/Segmented';
import { WindowHeader } from '../../shared/WindowHeader';
import { APPEARANCE_KEY, readAppearance, type AppearancePreference, type MotionChoice, type ThemeChoice } from '../../shared/appearance';
import { LINK_STYLE_KEY, LINK_STYLE_OPTIONS, readLinkStyle } from '../../shared/link_style';
import type { MemoStore } from '../../shared/useMemoivy';
import './settings.css';
import { LANGUAGE_NAMES, type LanguageChoice, t } from '../../shared/i18n';
import { LANGUAGE_KEY, readLanguage } from '../../shared/language';

const themeOptions: SegmentedOption<ThemeChoice>[] = [{ value: 'system', label: t('settings.system') }, { value: 'light', label: t('settings.light') }, { value: 'dark', label: t('settings.dark') }];
const languageOptions: SegmentedOption<LanguageChoice>[] = [{ value: 'system', label: t('settings.system') }, { value: 'ko', label: LANGUAGE_NAMES.ko }, { value: 'en', label: LANGUAGE_NAMES.en }];
const motionOptions: SegmentedOption<MotionChoice>[] = [{ value: 'system', label: t('settings.system') }, { value: 'reduce', label: t('settings.on') }, { value: 'full', label: t('settings.off') }];

export function Settings({ store, onClose }: { store: MemoStore; onClose: () => void }) {
  const saved = readAppearance(store.snapshot?.preferences);
  const [draft, setDraft] = useState<AppearancePreference | null>(null);
  const appearance = draft ?? saved;
  const [importState, setImportState] = useState<'idle' | 'pending' | 'done' | 'failed'>('idle');
  const importLegacy = async () => {
    setImportState('pending');
    try {
      const result = await store.bridge.importLegacy();
      setImportState(result ? 'done' : 'idle');
    } catch {
      setImportState('failed');
    }
  };
  const linkStyle = readLinkStyle(store.snapshot?.preferences);
  const language = readLanguage(store.snapshot?.preferences);
  const update = (patch: Partial<AppearancePreference>) => {
    const next = { ...appearance, ...patch };
    setDraft(next);
    void store.request('preference', { key: APPEARANCE_KEY, value: next }).then(() => setDraft(null)).catch(() => setDraft(null));
  };

  return <div className="settings-screen">
    <WindowHeader title={t('settings.title')} bridge={store.bridge} onClose={onClose} controls={['minimize']}/>
    <main className="settings-main">
      <Section title={t('settings.display')}>
        <Row label={t('settings.theme')} hint={t('settings.themeHint')}><Segmented name={t('settings.theme')} options={themeOptions} value={appearance.theme} onChange={(theme) => update({ theme })}/></Row>
        <Row label={t('settings.language')} hint={t('settings.languageHint')}><Segmented name={t('settings.language')} options={languageOptions} value={language} onChange={(value) => void store.request('preference', { key: LANGUAGE_KEY, value }).catch(() => undefined)}/></Row>
        <Row label={t('settings.reduceMotion')} hint={t('settings.reduceMotionHint')}><Segmented name={t('settings.reduceMotion')} options={motionOptions} value={appearance.motion} onChange={(motion) => update({ motion })}/></Row>
      </Section>
      <Section title={t('nav.canvas')}>
        <Row label={t('settings.linkStyle')} hint={t('settings.linkStyleHint')}><Segmented name={t('settings.linkStyle')} options={LINK_STYLE_OPTIONS} value={linkStyle} onChange={(value) => void store.request('preference', { key: LINK_STYLE_KEY, value }).catch(() => undefined)}/></Row>
      </Section>
      <Section title={t('settings.data')}>
        <Row label={t('settings.legacy')} hint={t('settings.legacyHint')}>
          <button className="secondary-button" disabled={!window.memoivy || importState === 'pending'} onClick={() => void importLegacy()}>{t('settings.import')}</button>
        </Row>
        <div className="settings-import-status" role="status">{{
          idle: '',
          pending: t('settings.importing'),
          done: t('settings.imported'),
          failed: t('settings.importFailed'),
        }[importState]}</div>
        <Row label={t('settings.backup')} hint={t('settings.backupHint')}><button className="secondary-button" disabled>{t('settings.comingSoon')}</button></Row>
        <Row label={t('settings.export')} hint={t('settings.exportHint')}><button className="secondary-button" disabled>{t('settings.comingSoon')}</button></Row>
      </Section>
      <Section title={t('settings.about')}>
        <Row label="MemoIvy" hint={t('settings.appHint')}><span className="settings-value">{version}</span></Row>
      </Section>
    </main>
  </div>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="settings-section" aria-label={title}><h2>{title}</h2><div className="settings-group">{children}</div></section>;
}

function Row({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return <div className="settings-row"><div><b>{label}</b><small>{hint}</small></div>{children}</div>;
}
