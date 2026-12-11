package traduzlibra.backend;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Vocabulário de cada versão do modelo, lido dos {@code model.json} publicados pelo app
 * (copiados de {@code web/public/models} no build). Só ids que estão aqui chegam ao gerador de
 * frases: o backend nunca recebe texto livre (ADR-0014).
 */
@Component
public class Vocabulario {

	/** versão do modelo → (id do sinal → palavra em português). */
	private final Map<String, Map<String, String>> versoes;

	public Vocabulario() {
		this(carregar("classpath*:models/*/model.json"));
	}

	Vocabulario(Map<String, Map<String, String>> versoes) {
		this.versoes = Map.copyOf(versoes);
	}

	/** Palavras em português da versão, na ordem do contrato; vazio se a versão não existe. */
	public Optional<Map<String, String>> palavras(String versaoDoModelo) {
		return Optional.ofNullable(versoes.get(versaoDoModelo));
	}

	static Map<String, Map<String, String>> carregar(String padrao) {
		var mapper = JsonMapper.builder().build();
		var resultado = new LinkedHashMap<String, Map<String, String>>();
		try {
			for (Resource r : new PathMatchingResourcePatternResolver().getResources(padrao)) {
				try (var in = r.getInputStream()) {
					JsonNode contrato = mapper.readTree(in);
					String versao = contrato.get("modelVersion").asString();
					var palavras = new LinkedHashMap<String, String>();
					contrato.get("labelsPt").properties().forEach(e -> palavras.put(e.getKey(), e.getValue().asString()));
					resultado.put(versao, Collections.unmodifiableMap(palavras));
				}
			}
		} catch (IOException e) {
			throw new UncheckedIOException("Não consegui ler o vocabulário dos modelos", e);
		}
		if (resultado.isEmpty()) throw new IllegalStateException("Nenhum model.json encontrado em " + padrao);
		return resultado;
	}
}
