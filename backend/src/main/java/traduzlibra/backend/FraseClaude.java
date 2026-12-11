package traduzlibra.backend;

import java.util.List;
import java.util.function.Function;

import com.anthropic.client.AnthropicClient;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.StructuredMessageCreateParams;
import com.anthropic.models.messages.StructuredOutputConfig;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/**
 * Frase natural com Claude Haiku 5.5 (ADR-0014). Recebe só palavras do vocabulário, já validadas,
 * e pede a resposta em saída estruturada. Se o modelo recusar, falhar ou devolver algo estranho,
 * lança {@link SemFrase}: o app mostra só os sinais.
 */
public class FraseClaude implements FraseGenerator {

	static final String MODELO = "claude-haiku-5-5";

	/** Tamanho máximo aceito para a frase; acima disso, o modelo provavelmente acrescentou coisas. */
	static final int MAX_CARACTERES = 160;

	/**
	 * Instruções fixas. Os exemplos são provisórios: precisam da revisão de quem sabe Libras (#70).
	 * O texto não muda entre pedidos, então não atrapalha um cache futuro.
	 */
	static final String INSTRUCOES = """
			Você converte sinais da Libras, já reconhecidos por um aplicativo, em uma frase curta em \
			português do Brasil. Os sinais chegam como palavras em português, na ordem em que foram feitos.

			Regras:
			- Use só o sentido dos sinais dados. Não acrescente fatos, pessoas, lugares, quantidades, \
			sentimentos, cortesias ("por favor", "obrigado") nem tempo verbal que os sinais não indiquem.
			- Não invente sujeito: se nenhum sinal indica quem, prefira uma frase sem sujeito ou nominal.
			- Pode reordenar as palavras e acrescentar só o que a gramática do português exige: artigos, \
			preposições, verbos de ligação ("é", "está", "fica") e concordância.
			- Na dúvida entre duas leituras, escolha a mais literal.
			- Responda apenas com a frase, com maiúscula inicial e pontuação final.

			Exemplos:
			- espelho → "Espelho."
			- cinco, bala → "Cinco balas."
			- sapo, amarelo → "Sapo amarelo."
			- banheiro, esquina → "O banheiro fica na esquina."
			- banco, esquina → "O banco fica na esquina."
			- filho, medo → "O filho está com medo."
			- barulho, ruim → "O barulho é ruim."
			- aluno, conhecer, América → "O aluno conhece a América."
			- vontade, maçã → "Vontade de maçã."
			""";

	/** Formato da resposta (saída estruturada). */
	public record Resposta(@JsonPropertyDescription("A frase em português") String frase) {
	}

	/** Uma chamada ao modelo; separada para os testes não chamarem a API. */
	interface Modelo extends Function<StructuredMessageCreateParams<Resposta>, Resultado> {
	}

	/** O que interessa da resposta: o motivo de parada e a frase, se houver. */
	record Resultado(boolean recusada, String frase) {
	}

	private final Modelo modelo;

	public FraseClaude(AnthropicClient client) {
		this(params -> {
			var resposta = client.messages().create(params);
			boolean recusada = resposta.stopReason().map(StopReason.REFUSAL::equals).orElse(false);
			String frase = resposta.content().stream()
					.flatMap(bloco -> bloco.text().stream())
					.map(texto -> texto.text().frase())
					.findFirst()
					.orElse(null);
			return new Resultado(recusada, frase);
		});
	}

	FraseClaude(Modelo modelo) {
		this.modelo = modelo;
	}

	static StructuredMessageCreateParams<Resposta> pedido(List<String> palavras) {
		return MessageCreateParams.builder()
				.model(MODELO)
				.maxTokens(2000L)
				.system(INSTRUCOES)
				// Esforço e formato juntos: chamar outputConfig duas vezes faz a segunda apagar a primeira.
				.outputConfig(StructuredOutputConfig.<Resposta>builder()
						.effort(OutputConfig.Effort.LOW)
						.format(Resposta.class)
						.build())
				.addUserMessage("Sinais: " + String.join(", ", palavras))
				.build();
	}

	@Override
	public Frase gerar(List<String> palavras) {
		Resultado resultado;
		try {
			resultado = modelo.apply(pedido(palavras));
		} catch (RuntimeException e) {
			// Sem detalhes do pedido no erro: o backend não registra as sequências.
			throw new SemFrase("Falha ao chamar o modelo: " + e.getClass().getSimpleName());
		}
		if (resultado.recusada()) throw new SemFrase("O modelo recusou");
		String frase = resultado.frase() == null ? "" : resultado.frase().strip();
		if (frase.isEmpty() || frase.length() > MAX_CARACTERES || frase.contains("\n")) {
			throw new SemFrase("Resposta fora do formato");
		}
		return new Frase(frase, "modelo");
	}

	/** Não deu para formar a frase; o app mostra só os sinais. */
	public static class SemFrase extends RuntimeException {
		public SemFrase(String motivo) {
			super(motivo);
		}
	}
}
