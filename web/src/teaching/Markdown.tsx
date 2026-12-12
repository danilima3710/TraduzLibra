import type { ReactNode } from 'react'

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:[^)]+\)|https?:\/\/[^\s)]*[^\s).,;:])/

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`')) return <span key={i}>{part.slice(1, -1)}</span>
    const link = /^\[([^\]]+)\]\((https?:[^)]+)\)$/.exec(part)
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener">{link[1]}</a>
    if (/^https?:/.test(part)) return <a key={i} href={part} target="_blank" rel="noopener">{part}</a>
    return part
  })
}

const cells = (row: string) => row.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

/** Só o que o termo usa: títulos, parágrafos, listas, tabelas, negrito e links. */
export function Markdown({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((block, i) => {
    const lines = block.split('\n')
    const heading = /^## (.+)$/.exec(block)
    if (heading) return <h3 key={i}>{inline(heading[1])}</h3>
    if (lines.every((l) => l.startsWith('- '))) {
      return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>
    }
    if (lines.every((l) => /^\d+\. /.test(l))) {
      return <ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ''))}</li>)}</ol>
    }
    if (lines[0].startsWith('|')) {
      const [head, , ...rows] = lines.map(cells)
      return (
        <table key={i}>
          <thead><tr>{head.map((c, j) => <th key={j} scope="col">{inline(c)}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>{row.map((c, j) => <td key={j} data-label={head[j]}>{inline(c)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      )
    }
    return <p key={i}>{inline(lines.join(' '))}</p>
  })
}
