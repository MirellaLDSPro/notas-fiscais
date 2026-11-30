// Gera o valor de ADMIN_PASSWORD_HASH para o login admin por usuário e senha.
//
//   npx tsx scripts/hash-admin-password.ts
//
// A senha é lida do terminal sem eco (ou de stdin, se vier por pipe) e nunca
// é gravada em lugar nenhum. Cole a linha impressa no .env.local / Vercel.
// Para trocar a senha, gere um novo hash e substitua a variável.
import { hashPassword } from "../lib/password";

const MIN_LEN = 12;

async function readHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const c of stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  }
  process.stderr.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stderr.write("\n");
          return resolve(value);
        }
        if (c === "\u0003") {
          stdin.setRawMode(false);
          process.stderr.write("\n");
          return reject(new Error("cancelado"));
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const pw = await readHidden("Nova senha do admin: ");
  if (pw.length < MIN_LEN) {
    console.error(`Senha muito curta (mínimo ${MIN_LEN} caracteres).`);
    process.exit(1);
  }
  if (process.stdin.isTTY) {
    const again = await readHidden("Repita a senha: ");
    if (again !== pw) {
      console.error("As senhas não conferem.");
      process.exit(1);
    }
  }
  const hash = await hashPassword(pw);
  console.log(`ADMIN_PASSWORD_HASH=${hash}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
