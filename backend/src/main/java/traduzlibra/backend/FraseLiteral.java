package traduzlibra.backend;

import java.util.List;

import org.springframework.stereotype.Component;

/**
 * Frase literal: as palavras na ordem dos sinais, com maiúscula e ponto ("Banheiro onde.").
 * Não interpreta nada; é a resposta segura quando não há modelo de linguagem.
 */
@Component
public class FraseLiteral implements FraseGenerator {

	@Override
	public Frase gerar(List<String> palavras) {
		String texto = String.join(" ", palavras);
		texto = Character.toUpperCase(texto.charAt(0)) + texto.substring(1) + ".";
		return new Frase(texto, "literal");
	}
}
