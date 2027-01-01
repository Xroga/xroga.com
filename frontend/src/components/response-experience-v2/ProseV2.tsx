'use client';

import React, { isValidElement, lazy, Suspense, useId, useMemo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { normalizeMathDelimitersV2, remarkMathPresentationV2 } from './mathSyntax';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { InlineImageV2, SourceLinkV2, SourceMarkV2 } from './SourceV2';
import { citationLabelNumber, numberedCitation, type CitationSource } from '@/lib/xrogaCitations';
import { remarkCitationsV2 } from './sourceRegistry';
import { safeLinkV2 } from './document';
import styles from './response-v2.module.css';
import { ComparisonV2 } from './ComparisonV2';
import { remarkEntityRolesV2 } from './entityRegistry';
import { supportedDiagramV2 } from './diagramSyntax';
import { headingV2 } from './headingMark';
import { withoutLongDashes } from '@/lib/longDashes';
import { ComputerFiles } from '@/components/terminal/ComputerFiles';
const MathV2 = lazy(() => import('./MathV2'));
const ArchitectureV2 = lazy(() => import('./ArchitectureV2'));

export function CodeV2({ text, language }: { text: string; language?: string }) {
  const id = useId();
  if (language?.toLowerCase() === 'xroga-files') return <ComputerFiles text={text} />;
  const diagram = language?.toLowerCase() === 'mermaid' ? supportedDiagramV2(text) : undefined;
  if (diagram) return <><Suspense fallback={<PlainCodeV2 text={text} language={language} />}><ArchitectureV2 node={{ ...diagram, id: `diagram-${id.replaceAll(':', '')}` }} /></Suspense><details><summary>Diagram source</summary><PlainCodeV2 text={text} language={language} /></details></>;
  return <PlainCodeV2 text={text} language={language} />;
}

/** The same block renderer as every other answer: drawn blocks, writing cards and code that can be run. */
function PlainCodeV2({ text, language }: { text: string; language?: string }) {
  return <div className="xv-formatted-response"><CodePanel code={text.replace(/\n$/, '')} language={language} /></div>;
}

const renderers = (sources: CitationSource[]): Components => ({
      p: ({ children, node }) => <p dir="auto" className={node?.properties?.['data-resource-v2'] === 'true' ? styles.entityRole : undefined}>{children}</p>,
      h1: ({ children }) => <h1 dir="auto">{headingV2(children)}</h1>,
      h2: ({ children }) => <h2 dir="auto">{headingV2(children)}</h2>,
      h3: ({ children }) => <h3 dir="auto">{headingV2(children)}</h3>,
      h4: ({ children }) => <h4 dir="auto">{headingV2(children)}</h4>,
      li: ({ children, node }) =><li dir="auto" className={node?.properties?.['data-resource-v2'] === 'true' ? styles.entityRole : undefined}>{children}</li>,
      a: ({ href, children }) => {
        const label = Array.isArray(children) ? children.join('') : children;
        const citation = typeof label === 'string' && href ? numberedCitation(label, href, sources) : undefined;
        if (citation && href) return <SourceLinkV2 url={href} title={citation.source.title} siteName={citation.source.siteName} number={citation.number} />;
        const number = typeof label === 'string' && sources.length ? citationLabelNumber(label) : undefined;
        if (number !== undefined) return <>[{number}]</>;
        if (!href) return <span>{children}</span>;
        if (href.startsWith('/')) return <a href={href}>{children}</a>;
        return <a href={href} target="_blank" rel="noopener noreferrer"><SourceMarkV2 url={href} /> {children}</a>;
      },
      img: ({ alt, src }) => <InlineImageV2 key={src} alt={alt} src={src} />,
      pre: ({ children }) => {
        if (!isValidElement<{ children?: ReactNode; className?: string }>(children)) return <pre>{children}</pre>;
        return <CodeV2 text={String(children.props.children ?? '')} language={children.props.className?.replace(/^language-/, '')} />;
      },
      code: ({ children, className }) => <code className={className}>{children}</code>,
      table: ({ children }) => <ComparisonV2>{children}</ComparisonV2>,
      span: ({ children, ...props }) => {
        const data = props as Record<string, unknown>;
        return typeof data['data-math-v2'] === 'string' ? <Suspense fallback={<span>{String(data['data-math-source'])}</span>}><MathV2 formula={data['data-math-v2']} source={String(data['data-math-source'])} display={data['data-display'] === 'true'} /></Suspense> : <span>{children as ReactNode}</span>;
      },
});

const NO_SOURCES: CitationSource[] = [];

export function ProseV2({ text, sources = NO_SOURCES }: { text: string; sources?: CitationSource[] }) {
  // The renderers must stay the same functions between redraws: a new one remounts everything it drew, closing
  // whatever the reader had opened inside the answer.
  const key = sources.map(source => source.url).join(' ');
  const components = useMemo(() => renderers(sources), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={styles.prose} dir="auto"><ReactMarkdown skipHtml
    remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkMathPresentationV2, remarkEntityRolesV2, ...(sources.length ? [remarkCitationsV2(sources)] : [])]}
    urlTransform={url => safeLinkV2(url) ?? ''}
    components={components}>{normalizeMathDelimitersV2(withoutLongDashes(text))}</ReactMarkdown></div>;
}
