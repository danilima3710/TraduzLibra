package traduzlibra.backend;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class LimitePorIpTest {

	static class Relogio extends Clock {
		Instant agora = Instant.parse("2026-12-11T12:00:00Z");

		@Override
		public Instant instant() {
			return agora;
		}

		@Override
		public java.time.ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(java.time.ZoneId zone) {
			return this;
		}
	}

	@Test
	void limitaPorMinutoPorDiaENoTotal() {
		var relogio = new Relogio();
		var limite = new LimitePorIp(2, 3, 5, relogio);
		assertThat(limite.permitir("a")).isTrue();
		assertThat(limite.permitir("a")).isTrue();
		assertThat(limite.permitir("a")).isFalse(); // 2 por minuto

		relogio.agora = relogio.agora.plus(Duration.ofMinutes(1));
		assertThat(limite.permitir("a")).isTrue();
		assertThat(limite.permitir("a")).isFalse(); // 3 por dia

		assertThat(limite.permitir("b")).isTrue();
		assertThat(limite.permitir("c")).isTrue(); // 5 no total
		assertThat(limite.permitir("d")).isFalse();

		relogio.agora = relogio.agora.plus(Duration.ofDays(1));
		assertThat(limite.permitir("a")).isTrue();
	}

	@Test
	void usaOUltimoIpDoProxyNaoOQueOClienteInventou() {
		var pedido = new MockHttpServletRequest();
		pedido.setRemoteAddr("10.0.0.1");
		assertThat(LimitePorIp.ip(pedido)).isEqualTo("10.0.0.1");
		pedido.addHeader("X-Forwarded-For", "1.2.3.4, 200.100.50.25");
		assertThat(LimitePorIp.ip(pedido)).isEqualTo("200.100.50.25");
	}
}
