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

	@ExceptionHandler({ MethodArgumentNotValidException.class, HttpMessageNotReadableException.class })
	@ResponseStatus(HttpStatus.BAD_REQUEST)
	public FraseController.Erro pedidoInvalido() {
		return new FraseController.Erro("Pedido inválido");
	}
}
