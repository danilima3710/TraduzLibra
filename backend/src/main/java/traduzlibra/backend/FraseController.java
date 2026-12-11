package traduzlibra.backend;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** API da frase natural (ADR-0014). */
@RestController
@RequestMapping("/api")
public class FraseController {

	/** Máximo de sinais por frase: limita custo e abuso. */
	static final int MAX_SINAIS = 8;

	private final Vocabulario vocabulario;
	private final FraseGenerator gerador;

	public FraseController(Vocabulario vocabulario, FraseGenerator gerador) {
		this.vocabulario = vocabulario;
		this.gerador = gerador;
	}

	public record PedidoFrase(
			@NotNull @Pattern(regexp = "\\d{4}\\.\\d{1,2}\\.\\d{1,3}") String modelVersion,
			@NotNull @Size(min = 1, max = MAX_SINAIS) List<@NotBlank @Size(max = 40) String> sinais) {
	}

	public record Erro(String erro) {
	}

	/** Usado pelo app ao ligar a câmera, para acordar o serviço que hiberna (Render). */
	@GetMapping("/saude")
	public Map<String, String> saude() {
		return Map.of("status", "ok");
	}

	@PostMapping("/frase")
	public ResponseEntity<?> frase(@Valid @RequestBody PedidoFrase pedido) {
		var palavrasDaVersao = vocabulario.palavras(pedido.modelVersion()).orElse(null);
		if (palavrasDaVersao == null) {
			return ResponseEntity.badRequest().body(new Erro("Versão do modelo desconhecida"));
		}
		List<String> palavras = new ArrayList<>();
		for (String sinal : pedido.sinais()) {
			String palavra = palavrasDaVersao.get(sinal);
			if (palavra == null) {
				return ResponseEntity.badRequest().body(new Erro("Sinal fora do vocabulário"));
			}
			palavras.add(palavra);
		}
		return ResponseEntity.ok(gerador.gerar(palavras));
	}
}
