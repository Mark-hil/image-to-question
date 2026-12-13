import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}

interface TextSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

/**
 * Splits text containing LaTeX delimiters ($$...$$, \[...\], $...$, \(...\))
 * into renderable plain-text and KaTeX math segments without breaking literal currency values like $50.
 */
function parseMathSegments(input: string): TextSegment[] {
  if (!input) return [];

  // Match display math ($$...$$ or \[...\]) or inline math (\(...\) or $...$)
  // For single $, require non-space after opening $ and before closing $, and avoid matching pure currency like "$50 and $60"
  const tokenRegex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g;

  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }

    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'display-math', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ type: 'display-math', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ type: 'inline-math', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      const inner = token.slice(1, -1);
      // Heuristic: if inner looks like prose between two currency prices (e.g. "10 and "), keep as text
      const looksLikeCurrencyProse = /^\d[\d,.]*\s+[a-zA-Z]{2,}/.test(inner);
      if (looksLikeCurrencyProse) {
        segments.push({ type: 'text', content: token });
      } else {
        segments.push({ type: 'inline-math', content: inner.trim() });
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIndex) });
  }

  return segments;
}

export const MathText: React.FC<MathTextProps> = ({ text, className, style }) => {
  const rendered = useMemo(() => {
    const segments = parseMathSegments(text || '');
    return segments.map((seg, idx) => {
      if (seg.type === 'text') {
        return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
      }

      try {
        const html = katex.renderToString(seg.content, {
          displayMode: seg.type === 'display-math',
          throwOnError: false,
          strict: false,
          trust: false,
        });

        if (seg.type === 'display-math') {
          return (
            <span
              key={idx}
              style={{ display: 'block', margin: '8px 0', overflowX: 'auto' }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={idx}
            style={{ display: 'inline-block', verticalAlign: 'baseline' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } catch {
        return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
      }
    });
  }, [text]);

  return (
    <span className={className} style={style}>
      {rendered}
    </span>
  );
};

