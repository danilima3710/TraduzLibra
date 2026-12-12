/**
 * Supabase da página "Ensinar sinais" (R10, ADR-0015), definido no build por `VITE_SUPABASE_URL` e
 * `VITE_SUPABASE_KEY` (a chave *publishable*, que é pública). Sem o endereço, a página avisa que
 * não está disponível e a tela "Sobre" não fala dela.
 */
export const SUPABASE_URL: string = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? ''
