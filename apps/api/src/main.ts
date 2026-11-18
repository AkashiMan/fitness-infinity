import "reflect-metadata";
import "./runtime-fixes.js";
import { createServer } from "node:http";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";

async function bootstrap() {
  const { AppModule } = await import("./app.module.js");
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.getHttpAdapter().getInstance().get("/", (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) => {
    res.status(200).json({ ok: true });
  });
  const configuredOrigins = process.env.CORS_ORIGIN?.split(",").map((item) => item.trim()).filter(Boolean);
  const origins = configuredOrigins?.length
    ? configuredOrigins
    : process.env.PORT
      ? true
      : ["http://127.0.0.1:4173", "http://localhost:4173"];
  app.enableCors({
    origin: origins,
    credentials: true,
    exposedHeaders: ["Content-Disposition", "X-Report-Rows"],
  });
  app.use((_req: unknown, res: { setHeader: (name: string, value: string) => void }, next: () => void) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy === "1" || trustProxy === "true") {
    app.getHttpAdapter().getInstance().set("trust proxy", 1);
  }
  const port = Number(process.env.PORT || process.env.API_PORT || 3001);
  if (process.env.PORT) {
    await app.listen(port);
    console.log(`Fitness Infinity API listening on port ${port}`);
  } else {
    const host = process.env.API_HOST || "127.0.0.1";
    await app.listen(port, host);
    console.log(`Fitness Infinity API on http://${host}:${port}/api`);
  }
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "The API failed to start";
  console.error(error);
  const port = Number(process.env.PORT || process.env.API_PORT || 3001);
  const server = createServer((_req, res) => {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ message }));
  });
  server.listen(port);
});
