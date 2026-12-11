package traduzlibra.backend;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class VocabularioTest {

	@Test
	void leAsPalavrasDeCadaVersaoPublicada() {
		var vocabulario = new Vocabulario();
		var palavras = vocabulario.palavras(FraseControllerTest.VERSAO).orElseThrow();
		assertThat(palavras).hasSize(20).containsEntry("MAÇÃ", "maçã").doesNotContainKey("NENHUM");
		assertThat(vocabulario.palavras("1999.1.0")).isEmpty();
	}
}
