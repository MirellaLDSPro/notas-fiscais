import { createClient, type RedisClientType } from "redis";

declare global {
  // eslint-disable-next-line no-var
  var __redisPromise: Promise<RedisClientType | null> | undefined;
  // eslint-disable-next-line no-var
  var __redisRetryAt: number | undefined;
}

const CONNECT_TIMEOUT_MS = 2000;
const MAX_RECONNECT_ATTEMPTS = 2;
// Depois de uma falha, fica sem Redis por este tempo antes de tentar de novo.
const RETRY_AFTER_FAILURE_MS = 60_000;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}: timeout de ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Cliente Redis compartilhado (singleton por processo). Retorna null quando
 * REDIS_URL não está configurada ou a conexão falha — quem chama deve ter
 * um fallback em memória.
 *
 * Falha rápido: com host inválido/fora do ar, o padrão do node-redis é tentar
 * reconectar para sempre e enfileirar comandos, o que travava requests
 * (ex.: login admin levando ~40s). Aqui a conexão tem timeout, desiste após
 * poucas tentativas e comandos sem conexão falham na hora.
 */
export async function getRedis(): Promise<RedisClientType | null> {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (globalThis.__redisPromise) return globalThis.__redisPromise;
  if (globalThis.__redisRetryAt && Date.now() < globalThis.__redisRetryAt) return null;

  globalThis.__redisPromise = (async () => {
    const client: RedisClientType = createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: CONNECT_TIMEOUT_MS,
        reconnectStrategy: (retries, cause) =>
          retries >= MAX_RECONNECT_ATTEMPTS ? cause : Math.min(200 * (retries + 1), 1000),
      },
    });
    let lastError: string | null = null;
    client.on("error", (err: Error) => {
      // Evita inundar o log com o mesmo erro a cada tentativa.
      if (err.message !== lastError) console.error("[redis] client error:", err.message);
      lastError = err.message;
    });
    client.on("end", () => {
      // Conexão encerrada (desistiu de reconectar): próxima chamada recria.
      globalThis.__redisPromise = undefined;
      globalThis.__redisRetryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
    });
    try {
      await withTimeout(client.connect(), CONNECT_TIMEOUT_MS * (MAX_RECONNECT_ATTEMPTS + 1), "redis connect");
      return client;
    } catch (err) {
      console.error("[redis] connect falhou, seguindo sem Redis:", err instanceof Error ? err.message : err);
      try {
        client.destroy();
      } catch {
        // já fechado
      }
      globalThis.__redisPromise = undefined;
      globalThis.__redisRetryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
      return null;
    }
  })();
  return globalThis.__redisPromise;
}

/** Roda um comando Redis com teto de tempo (para não travar a request). */
export function redisCommand<T>(p: Promise<T>, ms = 1000): Promise<T> {
  return withTimeout(p, ms, "redis command");
}
