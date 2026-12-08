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
const SAFE_URL = /^(\/(?!\/)[^\s"<>]*|https:\/\/[^\s"<>]+)$/;

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, url] = link;
      if (!SAFE_URL.test(url)) return label;
      return url.startsWith('/')
        ? <Link key={k} href={url}>{label}</Link>
        : <a key={k} href={url} target="_blank" rel="noopener noreferrer">{label}</a>;
    }
    return part;
  });
}

function withBreaks(text: string, key: string): ReactNode[] {
  return text.split('\n').flatMap((line, i, arr) => {
    const nodes = inline(line, `${key}-${i}`);
    return i < arr.length - 1 ? [...nodes, <br key={`${key}-br-${i}`} />] : nodes;
  });
}

export function ArticleBody({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {blocks.map((block, i) => {
        const key = `b${i}`;
        if (block.startsWith('### ')) return <h3 key={key}>{inline(block.slice(4).trim(), key)}</h3>;
        if (block.startsWith('## ')) return <h2 key={key}>{inline(block.slice(3).trim(), key)}</h2>;
        const lines = block.split('\n').map((l) => l.trim());
        if (lines.every((l) => l.startsWith('- '))) {
          return <ul key={key}>{lines.map((l, j) => <li key={`${key}-${j}`}>{inline(l.slice(2), `${key}-${j}`)}</li>)}</ul>;
        }
        if (lines.every((l) => /^\d+[.)] /.test(l))) {
          return <ol key={key}>{lines.map((l, j) => <li key={`${key}-${j}`}>{inline(l.replace(/^\d+[.)] /, ''), `${key}-${j}`)}</li>)}</ol>;
        }
        return <p key={key}>{withBreaks(block, key)}</p>;
      })}
    </>
  );
}
