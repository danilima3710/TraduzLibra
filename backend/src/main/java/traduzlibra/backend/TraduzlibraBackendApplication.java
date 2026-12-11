package traduzlibra.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Backend da frase natural (R8, ADR-0014): transforma sinais reconhecidos em uma frase em português. */
@SpringBootApplication
public class TraduzlibraBackendApplication {

	public static void main(String[] args) {
		SpringApplication.run(TraduzlibraBackendApplication.class, args);
	}
}
