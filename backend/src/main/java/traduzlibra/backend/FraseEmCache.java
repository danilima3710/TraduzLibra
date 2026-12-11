package traduzlibra.backend;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Guarda a frase de cada sequência de palavras: a mesma lista não chama o modelo de novo.
 * Fica só em memória (some quando o serviço hiberna) e guarda no máximo {@code limite} frases.
 */
public class FraseEmCache implements FraseGenerator {

	private final FraseGenerator gerador;
	private final Map<List<String>, Frase> cache;

	public FraseEmCache(FraseGenerator gerador, int limite) {
		this.gerador = gerador;
		this.cache = new LinkedHashMap<>(64, 0.75f, true) {
			@Override
			protected boolean removeEldestEntry(Map.Entry<List<String>, Frase> mais_antiga) {
				return size() > limite;
			}
		};
	}

	@Override
	public Frase gerar(List<String> palavras) {
		List<String> chave = List.copyOf(palavras);
		synchronized (cache) {
			Frase guardada = cache.get(chave);
			if (guardada != null) return guardada;
		}
		Frase nova = gerador.gerar(chave);
		synchronized (cache) {
			cache.put(chave, nova);
		}
		return nova;
	}
}
