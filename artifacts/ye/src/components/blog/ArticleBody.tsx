import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Article text → page, with a tiny, safe markdown subset (no HTML ever):
 *  - blank line between blocks
 *  - "## Heading" / "### Subheading"
 *  - lines starting "- " (bulleted list) or "1. " (numbered list)
 *  - **bold** and [link text](/path) — links only to site paths (/…) or https://
 * Anything else is a paragraph (single line breaks kept). Old posts written as
 * plain paragraphs with **bold** render exactly as before.
 */
const INLINE = /(\*\*[^*]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/g;
// Site paths (no "//" or "/\" — browsers read a backslash as a slash) or https.
const SAFE_URL = /^(\/(?![/\\])[^\s"<>\\]*|https:\/\/[^\s"<>\\]+)$/;

/** Text with line breaks → text and <br/>s. */
function lines(text: string, key: string): ReactNode[] {
  return text.split('\n').flatMap((line, i, arr) => (i < arr.length - 1 ? [line, <br key={`${key}-br${i}`} />] : [line]));
}

/** **bold** and [links](url); bold may span a line break, as in older posts. */
function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).flatMap((part, i): ReactNode[] => {
    const k = `${key}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return [<strong key={k}>{lines(part.slice(2, -2), k)}</strong>];
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, url] = link;
      if (!SAFE_URL.test(url)) return [label];
      return [url.startsWith('/')
        ? <Link key={k} href={url}>{label}</Link>
        : <a key={k} href={url} target="_blank" rel="noopener noreferrer">{label}</a>];
    }
    return lines(part, k);
  });
}

/** One block: a heading line may be followed by text in the same block. */
function renderBlock(block: string, key: string): ReactNode[] {
  const heading = /^(#{2,3}) (.+)$/m.exec(block.split('\n')[0]);
  if (heading) {
    const node = heading[1] === '##' ? <h2 key={key}>{inline(heading[2].trim(), key)}</h2> : <h3 key={key}>{inline(heading[2].trim(), key)}</h3>;
    const rest = block.split('\n').slice(1).join('\n').trim();
    return rest ? [node, ...renderBlock(rest, `${key}r`)] : [node];
  }
  const rows = block.split('\n').map((l) => l.trim());
  if (rows.every((l) => l.startsWith('- '))) {
    return [<ul key={key}>{rows.map((l, j) => <li key={`${key}-${j}`}>{inline(l.slice(2), `${key}-${j}`)}</li>)}</ul>];
  }
  if (rows.every((l) => /^\d+[.)] /.test(l))) {
    const start = Number.parseInt(rows[0], 10);
    return [<ol key={key} start={start > 1 ? start : undefined}>{rows.map((l, j) => <li key={`${key}-${j}`}>{inline(l.replace(/^\d+[.)] /, ''), `${key}-${j}`)}</li>)}</ol>];
  }
  return [<p key={key}>{inline(block, key)}</p>];
}

export function ArticleBody({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return <>{blocks.flatMap((block, i) => renderBlock(block, `b${i}`))}</>;
}
