import type { ReactNode } from 'react'
import { CameraIcon, CloudUpIcon, DownloadIcon, MicIcon, SendIcon, ShieldIcon } from './icons'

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
export function About() {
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
        </ul>
      </section>

      <section aria-labelledby="about-downloads">
        <h3 id="about-downloads" className="about-heading">
          <DownloadIcon />
          <span>Arquivos baixados</span>
        </h3>
        <p>
          Para funcionar, o app baixa o avatar do VLibras (vlibras.gov.br e cdn.jsdelivr.net) e, ao ligar a câmera, o
          detector de mãos MediaPipe (cdn.jsdelivr.net e storage.googleapis.com). São só downloads.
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
            <strong>Código do TraduzLibra:</strong> <a href={REPO}>github.com/danilima3710/TraduzLibra</a>.
          </li>
        </ul>
      </section>
    </div>
  )
}
