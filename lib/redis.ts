import { createClient, type RedisClientType } from "redis";

declare global {
  // eslint-disable-next-line no-var
  var __redisPromise: Promise<RedisClientType | null> | undefined;
}

/**
 * Cliente Redis compartilhado (singleton por processo). Retorna null quando
 * REDIS_URL não está configurada ou a conexão falha — quem chama deve ter
 * um fallback em memória.
 */
export async function getRedis(): Promise<RedisClientType | null> {
  if (globalThis.__redisPromise) return globalThis.__redisPromise;
  const url = process.env.REDIS_URL;
  if (!url) {
    globalThis.__redisPromise = Promise.resolve(null);
    return globalThis.__redisPromise;
  }
  globalThis.__redisPromise = (async () => {
    try {
      const client: RedisClientType = createClient({ url });
      client.on("error", (err) => console.error("[redis] client error:", err));
      await client.connect();
      return client;
    } catch (err) {
      console.error("[redis] connect falhou:", err);
      return null;
    }
  })();
  return globalThis.__redisPromise;
}
