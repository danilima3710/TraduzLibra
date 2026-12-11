package traduzlibra.backend;

import java.time.Clock;
import java.time.Duration;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.anthropic.client.okhttp.AnthropicOkHttpClient;

@Configuration
public class Configuracao implements WebMvcConfigurer {

	private static final Logger log = LoggerFactory.getLogger(Configuracao.class);

	@Value("${traduzlibra.cors.origens}")
	List<String> origens;

	@Value("${traduzlibra.limite.por-minuto}")
	int porMinuto;

	@Value("${traduzlibra.limite.por-dia}")
	int porDia;

	@Value("${traduzlibra.limite.total-por-dia}")
	int totalPorDia;

	/**
	 * Com {@code ANTHROPIC_API_KEY} definida (só no servidor, nunca no repositório), a frase vem
	 * do Claude Haiku 5.5; sem ela, a frase é literal. Nos dois casos, com cache por sequência.
	 */
	@Bean
	FraseGenerator fraseGenerator(@Value("${ANTHROPIC_API_KEY:}") String chave,
			@Value("${traduzlibra.cache.frases}") int limiteCache) {
		FraseGenerator gerador;
		if (chave.isBlank()) {
			log.info("ANTHROPIC_API_KEY ausente: frases literais");
			gerador = new FraseLiteral();
		} else {
			log.info("Frases com {}", FraseClaude.MODELO);
			gerador = new FraseClaude(AnthropicOkHttpClient.builder()
					.apiKey(chave)
					.timeout(Duration.ofSeconds(8))
					.maxRetries(1)
					.build());
		}
		return new FraseEmCache(gerador, limiteCache);
	}

	@Override
	public void addCorsMappings(CorsRegistry registro) {
		registro.addMapping("/api/**")
				.allowedOrigins(origens.toArray(String[]::new))
				.allowedMethods("GET", "POST")
				.allowedHeaders("Content-Type")
				.maxAge(3600);
	}

	@Override
	public void addInterceptors(InterceptorRegistry registro) {
		registro.addInterceptor(new LimitePorIp(porMinuto, porDia, totalPorDia, Clock.systemUTC()))
				.addPathPatterns("/api/frase");
	}
}
