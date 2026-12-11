package traduzlibra.backend;

import java.util.List;

/**
 * Transforma sinais reconhecidos em uma frase em português, sem acrescentar informação (R8).
 * A implementação com modelo de linguagem entra na #67; até lá, {@link FraseLiteral}.
 */
public interface FraseGenerator {

	/**
	 * @param palavras as palavras em português dos sinais, na ordem em que foram feitos
	 * @return a frase e de onde ela veio
	 */
	Frase gerar(List<String> palavras);

	record Frase(String frase, String fonte) {
	}
}
