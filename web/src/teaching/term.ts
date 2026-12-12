/**
 * O termo mostrado é o próprio `docs/gravacao/termo-ensinar-sinais.md`, para não haver duas versões
 * do texto. Ficam de fora as notas para quem mantém o projeto e as opções, que viram o formulário.
 */
import source from '../../../docs/gravacao/termo-ensinar-sinais.md?raw'

export function parseTerm(markdown: string): { version: string; body: string } {
  const text = markdown.replace(/\r\n/g, '\n')
  const version = /\*\*Versão:\*\* `([^`]+)`/.exec(text)?.[1]
  const start = text.indexOf('## Em poucas palavras')
  const end = text.indexOf('## 7. Suas escolhas')
  if (!version || start < 0 || end < start) throw new Error('termo fora do formato esperado')
  return { version, body: text.slice(start, end).trim() }
}

export const TERM = parseTerm(source)
