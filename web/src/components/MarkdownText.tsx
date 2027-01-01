import React from "react";

function parseInline(text: string): React.ReactNode[] {
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/(?!\/)[^\s)]*)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[1] && match[2]) {
      nodes.push(
        <a
          key={match.index}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent underline underline-offset-2 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {match[1]}
        </a>
      );
    } else if (match[3]) {
      nodes.push(
        <strong key={match.index} className="font-semibold text-foreground">
          {match[3]}
        </strong>
      );
    } else if (match[4]) {
      nodes.push(
        <code
          key={match.index}
          className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {match[4]}
        </code>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={match.index} className="italic">
          {match[5]}
        </em>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function startsTable(lines: string[], i: number): boolean {
  const rule = lines[i + 1];
  if (!lines[i].includes("|") || !rule?.includes("|")) return false;
  const marks = tableCells(rule);
  return marks.every((m) => /^:?-+:?$/.test(m)) && marks.length === tableCells(lines[i]).length;
}

/** Puts a table in its own block when other lines touch it. */
function splitTables(block: string): string[] {
  const lines = block.split("\n");
  const start = lines.findIndex((_, i) => startsTable(lines, i));
  if (start < 0) return [block];
  let end = start + 2;
  while (end < lines.length && lines[end].includes("|")) end++;
  const before = lines.slice(0, start).join("\n");
  const after = lines.slice(end).join("\n");
  return [
    ...(before ? [before] : []),
    lines.slice(start, end).join("\n"),
    ...(after ? splitTables(after) : []),
  ];
}

export function MarkdownText({ content }: { content: string }): React.JSX.Element {
  if (!content) return <span />;

  const blocks = content.trim().split(new RegExp("\n\n+")).flatMap(splitTables);

  return (
    <div className="space-y-3 leading-relaxed">
      {blocks.map((block, idx) => {
        const lines = block.split(new RegExp("\n"));

        if (startsTable(lines, 0)) {
          const header = tableCells(lines[0]);
          return (
            <div
              key={idx}
              role="region"
              aria-label="Table"
              tabIndex={0}
              className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-accent"
            >
              <table className="w-full border-y-2 border-foreground text-left text-sm sm:text-base">
                <thead>
                  <tr>
                    {header.map((cell, ci) => (
                      <th key={ci} scope="col" className="py-2 pr-4 align-bottom font-bold last:pr-0">
                        {parseInline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.slice(2).map((line, li) => {
                    const cells = tableCells(line);
                    return (
                      <tr key={li} className="border-t border-line">
                        {header.map((_, ci) => (
                          <td key={ci} className="min-w-28 py-2 pr-4 align-top last:pr-0">
                            {parseInline(cells[ci] ?? "")}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }

        if (lines.every((l) => l.startsWith("> ") || l === ">")) {
          return (
            <blockquote
              key={idx}
              className="my-2 border-l-4 border-accent/50 pl-3 py-1 text-sm text-muted italic bg-surface/50 rounded-r-lg"
            >
              {lines.map((l, li) => (
                <p key={li}>{parseInline(l.replace(/^>\s?/, ""))}</p>
              ))}
            </blockquote>
          );
        }

        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5 text-sm sm:text-base">
              {lines.map((l, li) => (
                <li key={li}>{parseInline(l.replace(/^\s*[-*]\s+/, ""))}</li >
              ))}
            </ul>
          );
        }

        if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-5 text-sm sm:text-base">
              {lines.map((l, li) => (
                <li key={li}>{parseInline(l.replace(/^\s*\d+\.\s+/, ""))}</li >
              ))}
            </ol>
          );
        }

        if (block.startsWith("### ")) {
          return (
            <h3 key={idx} className="pt-1 font-semibold text-base text-foreground">
              {parseInline(block.replace(/^###\s+/, ""))}
            </h3>
          );
        }
        if (block.startsWith("## ")) {
          return (
            <h2 key={idx} className="pt-2 font-bold text-lg text-foreground">
              {parseInline(block.replace(/^##\s+/, ""))}
            </h2>
          );
        }

        return (
          <p key={idx} className="leading-relaxed">
            {lines.map((line, li) => (
              <React.Fragment key={li}>
                {parseInline(line)}
                {li < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
