package traduzlibra.backend;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Esquenta o gerador assim que o serviço sobe. No plano Free do Render o serviço hiberna, e a
 * primeira frase depois de acordar levava ~15 s (carregar o SDK, abrir a conexão com a API e o
 * primeiro pedido com saída estruturada), mais que os 3 s que o app espera. O app acorda o
 * backend ao ligar a câmera; com isto, a primeira frase de verdade já encontra tudo pronto.
 *
 * <p>Custa um pedido mínimo ao modelo por vez que o serviço acorda, e não conta nos limites por IP.
 */
@Component
public class Aquecimento {

	private static final Logger log = LoggerFactory.getLogger(Aquecimento.class);

	/** Uma palavra do vocabulário; a frase fica no cache, como qualquer outra. */
	static final List<String> PALAVRAS = List.of("espelho");

	private final FraseGenerator gerador;

	public Aquecimento(FraseGenerator gerador) {
		this.gerador = gerador;
	}

	@EventListener(ApplicationReadyEvent.class)
	public void aoSubir() {
		Thread.ofVirtual().name("aquecimento").start(this::aquecer);
	}

	void aquecer() {
		long inicio = System.nanoTime();
		try {
			gerador.gerar(PALAVRAS);
			log.info("Gerador aquecido em {} ms", (System.nanoTime() - inicio) / 1_000_000);
		} catch (RuntimeException e) {
			log.warn("Aquecimento falhou: {}", e.getClass().getSimpleName());
		}
	}
}
