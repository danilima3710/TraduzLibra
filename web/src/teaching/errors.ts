import { TeachingError, type TeachingErrorKind } from './TeachingApi'

export const ERRORS: Record<TeachingErrorKind, string> = {
  'not-invited':
    'Esta conta não tem convite. Se você foi convidado, entre com o mesmo e-mail do convite ou fale com o responsável.',
  disabled: 'Seu acesso foi desativado. Fale com o responsável pelo projeto.',
  'signed-out': 'Sua entrada não foi concluída ou terminou. Entre de novo.',
  outdated: 'O termo mudou. Recarregue a página para ler a versão nova.',
  'word-closed': 'Esta palavra não recebe mais gravações. Escolha outra.',
  limit: 'Você chegou ao limite de gravações. Apague alguma para enviar outra.',
  'login-off': 'O login ainda não está ligado. Fale com o responsável pelo projeto.',
  unavailable: 'O serviço está fora do ar. Tente de novo em alguns minutos; se continuar, avise o responsável.',
}

export const kindOf = (error: unknown): TeachingErrorKind =>
  error instanceof TeachingError ? error.kind : 'unavailable'
