/**
 * Endereço do backend da frase natural (R8, ADR-0014), definido no build por `VITE_FRASE_API_URL`.
 * Vazio: o app não forma frases e nada além do que já saía sai do aparelho.
 */
export const FRASE_API_URL: string = (import.meta.env.VITE_FRASE_API_URL ?? '').replace(/\/+$/, '')
