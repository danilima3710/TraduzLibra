package traduzlibra.backend;

import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Limites contra abuso e custo (ADR-0014): pedidos de frase por IP por minuto e por dia, e um
 * teto diário para o serviço inteiro. Em memória: basta para uma instância só, que é o caso.
 */
public class LimitePorIp implements HandlerInterceptor {

	private final int porMinuto;
	private final int porDia;
	private final int totalPorDia;
	private final Clock relogio;

	/** IP → [minuto, contagem no minuto, dia, contagem no dia]. */
	private final Map<String, long[]> contagens = new ConcurrentHashMap<>();
	private long diaTotal = -1;
	private int contagemTotal;

	public LimitePorIp(int porMinuto, int porDia, int totalPorDia, Clock relogio) {
		this.porMinuto = porMinuto;
		this.porDia = porDia;
		this.totalPorDia = totalPorDia;
		this.relogio = relogio;
	}

	@Override
	public boolean preHandle(HttpServletRequest pedido, HttpServletResponse resposta, Object handler)
			throws Exception {
		if (!"POST".equals(pedido.getMethod())) return true;
		if (permitir(ip(pedido))) return true;
		resposta.setStatus(429);
		resposta.setContentType("application/json");
		resposta.setCharacterEncoding("UTF-8");
		resposta.getWriter().write("{\"erro\":\"Muitos pedidos. Tente de novo mais tarde.\"}");
		return false;
	}

	synchronized boolean permitir(String ip) {
		long agora = relogio.millis();
		long minuto = agora / 60_000;
		long dia = agora / 86_400_000;

		if (dia != diaTotal) {
			diaTotal = dia;
			contagemTotal = 0;
			contagens.clear();
		}
		if (contagemTotal >= totalPorDia) return false;

		long[] c = contagens.computeIfAbsent(ip, k -> new long[] { minuto, 0, dia, 0 });
		if (c[0] != minuto) {
			c[0] = minuto;
			c[1] = 0;
		}
		if (c[1] >= porMinuto || c[3] >= porDia) return false;
		c[1]++;
		c[3]++;
		contagemTotal++;
		return true;
	}

	/**
	 * IP de quem pediu. Atrás do proxy do Render, é o último item de X-Forwarded-For (o que o
	 * próprio proxy acrescentou); os anteriores vêm do cliente e podem ser inventados.
	 */
	static String ip(HttpServletRequest pedido) {
		String encaminhado = pedido.getHeader("X-Forwarded-For");
		if (encaminhado != null && !encaminhado.isBlank()) {
			String[] partes = encaminhado.split(",");
			return partes[partes.length - 1].strip();
		}
		return pedido.getRemoteAddr();
	}
}
