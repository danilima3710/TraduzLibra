# Build a partir da raiz do repositório (o backend lê o vocabulário de web/public/models):
#   docker build -f backend/Dockerfile -t traduzlibra-backend .
FROM eclipse-temurin:21-jdk AS build
WORKDIR /repo
COPY web/public/models/ web/public/models/
COPY backend/.mvn/ backend/.mvn/
COPY backend/mvnw backend/pom.xml backend/
RUN cd backend && ./mvnw -q -B dependency:go-offline
COPY backend/src/ backend/src/
RUN cd backend && ./mvnw -q -B -DskipTests package && cp target/traduzlibra-backend-*.jar /app.jar

FROM eclipse-temurin:21-jre
RUN useradd --system --uid 10001 app
USER app
COPY --from=build /app.jar /app.jar
# Plano Free do Render: 512 MB de memória.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC -XX:TieredStopAtLevel=1"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
