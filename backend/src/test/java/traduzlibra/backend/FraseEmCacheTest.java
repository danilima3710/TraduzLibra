package traduzlibra.backend;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

class FraseEmCacheTest {

	@Test
	void mesmaSequenciaNaoChamaDeNovoEOLimiteDescartaAMaisAntiga() {
		List<List<String>> chamadas = new ArrayList<>();
		FraseGenerator contador = palavras -> {
			chamadas.add(palavras);
			return new FraseGenerator.Frase(String.join(" ", palavras), "modelo");
		};
		var cache = new FraseEmCache(contador, 2);
		cache.gerar(List.of("banco"));
		cache.gerar(List.of("banco"));
		assertThat(chamadas).hasSize(1);

		cache.gerar(List.of("sapo"));
		cache.gerar(List.of("maçã"));
		cache.gerar(List.of("banco"));
		assertThat(chamadas).hasSize(4);
	}
}
