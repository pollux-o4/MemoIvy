import { t } from '../../../i18n';
/** 링크 미리보기의 순수 규칙: 커서 위치의 링크 찾기와 표시 정보. */
export type LinkTarget = { from: number; to: number; url: string; label: string };

/** Finds inline Markdown links and bare web/mail URLs without depending on parser node names. */
export function findLinkAt(text: string, position: number): LinkTarget | null {
  const links: LinkTarget[] = [];
  const markdown = /!?\[([^\]]*)\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+[^)]*)?\s*\)/g;
  for (const match of text.matchAll(markdown)) {
    const hasBang = match[0].startsWith('!');
    const markupEnd = match.index + match[0].length;
    if (hasBang) {
      const escapes = /\\+$/.exec(text.slice(0, match.index))?.[0].length ?? 0;
      if (escapes % 2 === 0) {
        // Suppress the bare URL fallback for image destinations as well.
        if (position >= match.index && position < markupEnd) return null;
        continue;
      }
    }
    if (!match[1]) continue;

    const raw = match[2];
    const url = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
    const destinationStart = match[0].indexOf(raw, match[1].length + 3);
    const from = match.index + destinationStart + (raw.startsWith('<') ? 1 : 0);
    const link = { from, to: from + url.length, url, label: match[1] };
    if (position >= match.index + Number(hasBang) && position < markupEnd) return link;
    links.push(link);
  }
  const bare = /(?:https?:\/\/|mailto:)[^\s<>()[\]]+/gi;
  for (const match of text.matchAll(bare)) {
    const from = match.index ?? 0;
    const to = from + match[0].replace(/[.,!?;:]$/, '').length;
    if (!links.some((link) => from < link.to && to > link.from)) {
      links.push({ from, to, url: text.slice(from, to), label: '' });
    }
  }
  return links.find(({ from, to }) => position >= from && position <= to) ?? null;
}

export function externalLinkUrl(url: string) {
  const hostnameWithoutScheme = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:[/?#][^\s]*)?$/i;
  return hostnameWithoutScheme.test(url) ? `https://${url}` : url;
}

export function linkInfo(url: string, label: string) {
  const target = externalLinkUrl(url);
  let host = url;
  let rest = '';
  const mail = url.toLowerCase().startsWith('mailto:');
  try {
    const parsed = new URL(target);
    host = mail ? parsed.pathname.split('@').at(-1) || url : parsed.host;
    rest = mail ? '' : `${target !== url && parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    // Keep unsupported or malformed destinations visible so the user can inspect them.
  }
  const named = label.trim() !== '' && label !== url;
  const warning = !mail && !target.toLowerCase().startsWith('https://')
    ? t('link.insecure')
    : '';
  const initial = host.replace(/^www\./i, '').charAt(0).toLocaleUpperCase() || '?';
  return { host, rest, mail, named, title: named ? label.trim() : host, address: named ? `${host}${rest}` : rest, badge: mail ? '@' : initial, warning };
}
