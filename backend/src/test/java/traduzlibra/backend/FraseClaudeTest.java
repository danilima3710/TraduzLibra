package traduzlibra.backend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StructuredMessageCreateParams;

/** Sem chamar a API: o modelo é trocado por uma função. */
class FraseClaudeTest {

	@Test
	void pedidoUsaHaikuEsforcoBaixoSaidaEstruturadaESoAsPalavras() {
		var params = FraseClaude.pedido(List.of("banheiro", "esquina")).rawParams();
		assertThat(params.model().asString()).isEqualTo("claude-haiku-5-5");
		var config = params.outputConfig().orElseThrow();
		assertThat(config.effort()).contains(OutputConfig.Effort.LOW);
		assertThat(config.format()).isPresent();
		assertThat(params.system().orElseThrow().string().orElseThrow()).contains("Não acrescente fatos");
		assertThat(params.messages()).hasSize(1);
		assertThat(params.messages().get(0).content().string().orElseThrow()).contains("Sinais: banheiro, esquina");
	}

	@Test
	void devolveAFraseDoModelo() {
		List<StructuredMessageCreateParams<FraseClaude.Resposta>> pedidos = new ArrayList<>();
		var gerador = new FraseClaude(p -> {
			pedidos.add(p);
			return new FraseClaude.Resultado(false, "  O banheiro fica na esquina. ");
		});
		var frase = gerador.gerar(List.of("banheiro", "esquina"));
		assertThat(frase.frase()).isEqualTo("O banheiro fica na esquina.");
		assertThat(frase.fonte()).isEqualTo("modelo");
		assertThat(pedidos).hasSize(1);
	}

	@Test
	void recusaErroOuRespostaForaDoFormatoViramSemFrase() {
		var palavras = List.of("banco");
		assertThatThrownBy(() -> new FraseClaude(p -> new FraseClaude.Resultado(true, null)).gerar(palavras))
				.isInstanceOf(FraseClaude.SemFrase.class);
		assertThatThrownBy(() -> new FraseClaude(p -> {
			throw new IllegalStateException("rede caiu: banco");
		}).gerar(palavras)).isInstanceOf(FraseClaude.SemFrase.class).hasMessageNotContaining("banco");
		assertThatThrownBy(() -> new FraseClaude(p -> new FraseClaude.Resultado(false, " ")).gerar(palavras))
				.isInstanceOf(FraseClaude.SemFrase.class);
		assertThatThrownBy(() -> new FraseClaude(p -> new FraseClaude.Resultado(false, "x".repeat(200))).gerar(palavras))
				.isInstanceOf(FraseClaude.SemFrase.class);
		assertThatThrownBy(() -> new FraseClaude(p -> new FraseClaude.Resultado(false, "Banco.\nOutra coisa")).gerar(palavras))
				.isInstanceOf(FraseClaude.SemFrase.class);
	}
}
