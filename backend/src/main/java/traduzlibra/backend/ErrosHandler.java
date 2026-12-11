package traduzlibra.backend;

import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Respostas de erro curtas e sem ecoar o que foi enviado. */
@RestControllerAdvice
public class ErrosHandler {

	private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ErrosHandler.class);

	@ExceptionHandler({ MethodArgumentNotValidException.class, HttpMessageNotReadableException.class })
	@ResponseStatus(HttpStatus.BAD_REQUEST)
	public FraseController.Erro pedidoInvalido() {
		return new FraseController.Erro("Pedido inválido");
	}

	/** O modelo não formou a frase: o app mostra só os sinais. O motivo vai só para o log. */
	@ExceptionHandler(FraseClaude.SemFrase.class)
	@ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
	public FraseController.Erro semFrase(FraseClaude.SemFrase e) {
		log.warn("Sem frase: {}", e.getMessage());
		return new FraseController.Erro("Frase indisponível");
	}
}
