package traduzlibra.backend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

class AquecimentoTest {

	@Test
	void pedeUmaFraseMinimaENaoDerrubaOServicoSeFalhar() {
		List<List<String>> pedidos = new ArrayList<>();
		new Aquecimento(palavras -> {
			pedidos.add(palavras);
			return new FraseGenerator.Frase("Espelho.", "modelo");
		}).aquecer();
		assertThat(pedidos).containsExactly(List.of("espelho"));

		assertThatCode(() -> new Aquecimento(palavras -> {
			throw new FraseClaude.SemFrase("sem rede");
		}).aquecer()).doesNotThrowAnyException();
	}
}
