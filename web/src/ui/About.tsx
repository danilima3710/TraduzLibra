import type { ReactNode } from 'react'
import { CameraIcon, CloudUpIcon, DownloadIcon, MicIcon, SendIcon, ShieldIcon, SpeakerIcon } from './icons'
import { FRASE_API_URL } from '../sentence/config'
import { SUPABASE_URL } from '../teaching/config'

const REPO = 'https://github.com/danilima3710/TraduzLibra'

function Item({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="about-item">
      <span className="about-icon">{icon}</span>
      <div>
        <h4>{title}</h4>
        <p>{children}</p>
      </div>
    </li>
  )
}

/**
 * Sobre e privacidade (R7, ADR-0011): o que fica e o que sai do aparelho, e créditos.
 * Frases curtas e um ícone por item, para ler rápido.
 */
interface AboutProps {
  /** O app forma frases pelo backend (ADR-0014). Padrão: só quando o build tem o endereço dele. */
  formsSentences?: boolean
  /** Existe a tela "Ensinar sinais" (ADR-0015). Padrão: só quando o build tem o endereço do Supabase. */
  teachesSigns?: boolean
}

export function About({
  formsSentences = FRASE_API_URL !== '',
  teachesSigns = SUPABASE_URL !== '',
}: AboutProps = {}) {
  return (
    <div className="about">
      <p className="about-lead">
        O TraduzLibra ajuda uma pessoa surda e uma pessoa ouvinte a conversar. É um projeto de portfólio em
        desenvolvimento e <strong>não substitui intérpretes</strong>.
      </p>

      <section aria-labelledby="about-stays">
        <h3 id="about-stays" className="about-heading about-heading--stays">
          <ShieldIcon />
          <span>Fica no seu aparelho</span>
        </h3>
        <ul className="about-list">
          <Item icon={<CameraIcon />} title="Imagem da câmera">
            É processada aqui mesmo, no navegador. Não é gravada nem enviada. A câmera começa desligada e desliga
            quando você sai da tela de conversa.
          </Item>
        </ul>
      </section>

      <section aria-labelledby="about-leaves">
        <h3 id="about-leaves" className="about-heading about-heading--leaves">
          <CloudUpIcon />
          <span>Sai do seu aparelho</span>
        </h3>
        <ul className="about-list">
          <Item icon={<SendIcon />} title="Frases enviadas ao avatar">
            O texto vai para o VLibras, serviço do Governo Federal, que o traduz para Libras.
          </Item>
          <Item icon={<MicIcon />} title="Sua voz, se usar o microfone">
            Quem reconhece a fala é o navegador. No Chrome e no Edge, o áudio vai para servidores do Google ou da
            Microsoft. O TraduzLibra só recebe o texto.
          </Item>
          {formsSentences && (
            <Item icon={<SendIcon />} title="Sinais enviados para formar a frase">
              Para montar a frase sugerida, a lista de sinais reconhecidos (só as palavras, sem imagem nem pontos do
              corpo) vai para o servidor do TraduzLibra, que a repassa ao modelo de linguagem Claude, da Anthropic.
              Nada disso é gravado pelo TraduzLibra. Dá para desligar em "Formar frases".
            </Item>
          )}
          <Item icon={<SpeakerIcon />} title="Palavras faladas em voz alta">
            Quem fala os sinais reconhecidos é o navegador. O app prefere uma voz instalada no aparelho; se só houver
            vozes online (como algumas do Chrome), as palavras vão para o servidor dessa voz. Dá para desligar a voz.
          </Item>
          {teachesSigns && (
            <Item icon={<CloudUpIcon />} title="Movimentos, só de quem ensina sinais">
              Pessoas convidadas podem ensinar palavras novas em outra página, com login. Só os movimentos (pontos das
              mãos e do corpo) são guardados, nunca vídeo, e só depois de aceitar o{' '}
              <a href={`${REPO}/blob/main/docs/gravacao/termo-ensinar-sinais.md`}>termo de consentimento</a>. Quem só
              conversa não envia nada disso.
            </Item>
          )}
        </ul>
      </section>

      <section aria-labelledby="about-downloads">
        <h3 id="about-downloads" className="about-heading">
          <DownloadIcon />
          <span>Arquivos baixados</span>
        </h3>
        <p>
          Para funcionar, o app baixa o avatar do VLibras (vlibras.gov.br e cdn.jsdelivr.net) e, ao ligar a câmera, o
          detector de mãos e do corpo MediaPipe (cdn.jsdelivr.net e storage.googleapis.com), o ONNX Runtime
          (cdn.jsdelivr.net) e o modelo de sinais (deste site). São só downloads: o reconhecimento roda no aparelho.
        </p>
        <p>
          O MediaPipe pode tentar enviar estatísticas de uso ao Google; a política de segurança deste site bloqueia esse
          envio.
        </p>
      </section>

      <section aria-labelledby="about-tracking">
        <h3 id="about-tracking" className="about-heading">
          <ShieldIcon />
          <span>Estatísticas de uso</span>
        </h3>
        <p>O TraduzLibra não usa cookies nem estatísticas de uso próprias.</p>
        <p>
          A janela do avatar é do VLibras e pergunta se pode coletar dados anônimos de uso. Essa escolha é sua e vale
          para o VLibras: a política de segurança deste site não alcança a janela do avatar. Se não quiser, toque em
          “Não aceitar”.
        </p>
        <p>
          Você pode conferir: a política está no código-fonte da página e cada requisição aparece na aba Rede das
          ferramentas do navegador. Detalhes na{' '}
          <a href={`${REPO}/blob/main/docs/adr/0011-privacidade-no-aparelho.md`}>decisão de privacidade (ADR-0011)</a>.
        </p>
      </section>

      <section aria-labelledby="about-credits">
        <h3 id="about-credits" className="about-heading">
          <span>Créditos</span>
        </h3>
        <ul className="credits">
          <li>
            <strong>Avatar e tradução para Libras:</strong> <a href="https://www.gov.br/governodigital/pt-br/vlibras">VLibras</a>,
            do Governo Federal, software livre sob licença{' '}
            <a href="https://www.gnu.org/licenses/lgpl-3.0.html">LGPL-3.0</a>.{' '}
            <a href="https://github.com/spbgovbr-vlibras">Código-fonte do VLibras</a>. Usado sem modificações.
          </li>
          <li>
            <strong>Detector de mãos e do corpo:</strong>{' '}
            <a href="https://github.com/google-ai-edge/mediapipe">MediaPipe</a>, do Google, sob licença Apache-2.0.
          </li>
          <li>
            <strong>Dados de treino do reconhecimento de sinais:</strong> MINDS-Libras, de S. G. M. Almeida, T. M.
            Rezende, G. T. B. Almeida, A. C. R. Toffolo e F. G. Guimarães (Zenodo, 2019,{' '}
            <a href="https://doi.org/10.5281/zenodo.2667329">doi:10.5281/zenodo.2667329</a>), sob licença{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/deed.pt_BR">CC BY 4.0</a>. O modelo foi treinado com os
            pontos do corpo extraídos dos vídeos; nenhum vídeo é distribuído.
          </li>
          <li>
            <strong>Execução do modelo:</strong> <a href="https://github.com/microsoft/onnxruntime">ONNX Runtime</a>,
            da Microsoft, sob licença MIT.
          </li>
          <li>
            <strong>Código do TraduzLibra:</strong> <a href={REPO}>github.com/danilima3710/TraduzLibra</a>.
          </li>
        </ul>
      </section>
    </div>
  )
}
