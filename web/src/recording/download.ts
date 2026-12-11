/** Baixa um arquivo pelo navegador (o único jeito de uma gravação sair do aparelho, ADR-0011). */
export type SaveFile = (name: string, contents: Blob) => void

export const saveWithDownload: SaveFile = (name, contents) => {
  const url = URL.createObjectURL(contents)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
