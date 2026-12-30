import type { ReactNode } from 'react';

interface FormattedMessageProps {
  content: string;
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1A1916] dark:text-[#F7F5F0]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      const inner = token.slice(1, -1);
      return (
        <code
          key={idx}
          className={`rounded bg-[#ECE9E0] px-1.5 py-0.5 font-mono text-[0.85em] tabular-nums text-[#1B4332] dark:bg-[#262B28] dark:text-[#86EFAC] ${
            inner.length <= 24 ? 'whitespace-nowrap' : ''
          }`}
        >
          {inner}
        </code>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    return token;
  });
}

export function FormattedMessage({ content }: FormattedMessageProps) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keyPrefix}`} className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-[#64615A] dark:marker:text-[#8C8980]">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line.startsWith('- ') || line.startsWith('• ')) {
      listItems.push(line.slice(2));
      return;
    }

    flushList(index);

    if (!line) {
      return;
    }

    // Standalone bold heading line
    if (line.startsWith('**') && line.endsWith('**') && line.indexOf('**', 2) === line.length - 2) {
      blocks.push(
        <p key={`heading-${index}`} className="mt-3 first:mt-0 mb-1 font-semibold text-[#1A1916] dark:text-[#F7F5F0]">
          {line.slice(2, -2)}
        </p>
      );
      return;
    }

    blocks.push(
      <p key={`p-${index}`} className="mt-2.5 first:mt-0 leading-relaxed">
        {renderInline(line)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="text-[15px] text-[#2A2824] dark:text-[#E5E3DC]">{blocks}</div>;
}
