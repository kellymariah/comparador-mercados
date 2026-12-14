import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const CHALLENGE_SECRET = process.env.AUTH_CHALLENGE_SECRET || randomBytes(32).toString("hex");
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const usedNonces = new Map<string, number>();
const rateBuckets = new Map<string, number[]>();

export interface AntiBotChallenge {
  prompt: string;
  challengeToken: string;
}

function pruneUsedNonces(now: number) {
  if (usedNonces.size < 200) return;
  for (const [nonce, exp] of usedNonces) {
    if (exp < now) usedNonces.delete(nonce);
  }
}

function signPayload(payload: string): string {
  return createHmac("sha256", CHALLENGE_SECRET).update(payload).digest("hex");
}

export function createAntiBotChallenge(): AntiBotChallenge {
  const a = randomInt(2, 10);
  const b = randomInt(1, 10);
  const useSub = randomInt(0, 2) === 1 && a > b;
  const answer = useSub ? a - b : a + b;
  const prompt = useSub ? `Quanto é ${a} − ${b}?` : `Quanto é ${a} + ${b}?`;
  const exp = Date.now() + CHALLENGE_TTL_MS;
  const nonce = randomBytes(8).toString("hex");
  const payload = `${answer}.${exp}.${nonce}`;
  const sig = signPayload(payload);
  return {
    prompt,
    challengeToken: `${payload}.${sig}`,
  };
}

export function verifyAntiBotChallenge(
  challengeToken: string | undefined,
  answerRaw: string | number | undefined,
): { ok: boolean; error?: string } {
  if (!challengeToken || typeof challengeToken !== "string") {
    return { ok: false, error: "Resolva a verificação anti-robô para continuar." };
  }
  const parts = challengeToken.split(".");
  if (parts.length !== 4) {
    return { ok: false, error: "Verificação anti-robô inválida. Atualize o desafio e tente novamente." };
  }
  const [expectedAnswer, expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  const now = Date.now();
  if (!Number.isFinite(exp) || now > exp) {
    return { ok: false, error: "Verificação anti-robô expirada. Gere um novo desafio." };
  }

  const payload = `${expectedAnswer}.${expStr}.${nonce}`;
  const expectedSig = signPayload(payload);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, error: "Verificação anti-robô inválida." };
  }

  if (usedNonces.has(nonce)) {
    return { ok: false, error: "Este desafio já foi usado. Gere um novo desafio." };
  }

  const normalizedAnswer = String(answerRaw ?? "").trim();
  if (!/^-?\d+$/.test(normalizedAnswer) || normalizedAnswer !== expectedAnswer) {
    return { ok: false, error: "Resposta da verificação anti-robô incorreta." };
  }

  pruneUsedNonces(now);
  usedNonces.set(nonce, exp);
  return { ok: true };
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export async function sendVerificationEmail(input: {
  to: string;
  name: string;
  code: string;
}): Promise<{ delivery: "sent" | "preview" }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { delivery: "preview" };
  }

  const from = process.env.EMAIL_FROM?.trim() || "Comparador de Supermercados <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: `Seu código de confirmação: ${input.code}`,
        html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;">
          <h2 style="color:#0f766e;margin:0 0 12px;">Confirme sua conta</h2>
          <p>Olá, ${input.name.replace(/[<>&"]/g, "")}!</p>
          <p>Use o código abaixo para confirmar sua conta no <strong>Comparador de Supermercados</strong>:</p>
          <div style="font-size:32px;font-weight:700;letter-spacing:6px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;padding:14px;text-align:center;color:#0f766e;margin:18px 0;">
            ${input.code}
          </div>
          <p style="color:#64748b;font-size:13px;">Este código expira em 30 minutos. Se você não criou esta conta, ignore este e-mail.</p>
        </div>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { delivery: "preview" };
    }
    return { delivery: "sent" };
  } catch {
    return { delivery: "preview" };
  }
}
