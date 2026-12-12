/**
 * Endereço do Supabase da tela "Ensinar sinais" (R10, ADR-0015), definido no build por
 * `VITE_SUPABASE_URL`. Vazio: a tela não existe neste build e a página "Sobre" não fala dela.
 */
export const SUPABASE_URL: string = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
