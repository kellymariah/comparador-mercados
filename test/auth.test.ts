import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  checkRateLimit,
  createAntiBotChallenge,
  verifyAntiBotChallenge,
} from "../src/auth-security.ts";
import { LocalStorage, UnverifiedAccountError } from "../src/storage.ts";

test("registerUser exige confirmação de código, loginUser e deleteAccount removem conta e dados", () => {
  const dbPath = join(tmpdir(), `comparador-auth-test-${Date.now()}.sqlite`);
  try {
    const storage = new LocalStorage(dbPath);
    const { user, verificationCode } = storage.registerUser({
      name: "Kelly",
      email: "kelly@exemplo.com",
      password: "segredo123",
      defaultCep: "01310-100",
    });

    assert.equal(user.email, "kelly@exemplo.com");
    assert.equal(user.verified, false);
    assert.match(verificationCode, /^\d{6}$/);

    // Conta não confirmada não pode logar ainda
    assert.throws(
      () => storage.loginUser("kelly@exemplo.com", "segredo123"),
      (err) => err instanceof UnverifiedAccountError,
    );

    // Código incorreto falha
    assert.throws(() => storage.verifyAccount("kelly@exemplo.com", "000000"));

    // Reenviar gera novo código válido
    const resent = storage.resendVerificationCode("kelly@exemplo.com");
    assert.match(resent.verificationCode, /^\d{6}$/);

    // Confirmar conta libera sessão
    const verified = storage.verifyAccount("kelly@exemplo.com", resent.verificationCode);
    assert.equal(verified.user.verified, true);
    assert.equal(storage.getUserByToken(verified.token)?.id, user.id);

    // Duplicado já verificado falha
    assert.throws(() =>
      storage.registerUser({ name: "Outra", email: "KELLY@exemplo.com", password: "segredo123" }),
    );
    assert.throws(() => storage.loginUser("kelly@exemplo.com", "errada"));

    const login = storage.loginUser("kelly@exemplo.com", "segredo123");
    assert.equal(login.user.id, user.id);

    storage.saveList(
      { id: "l1", name: "Minha lista", cep: "01310100", items: [], updatedAt: new Date().toISOString() },
      user.id,
    );
    storage.createAlert({ query: "arroz 5kg", cep: "01310100", targetPrice: 20 }, user.id);
    assert.equal(storage.listSavedLists(user.id).length, 1);
    assert.equal(storage.listAlerts(user.id).length, 1);

    storage.deleteAccount(user.id);

    assert.equal(storage.getUserByToken(verified.token), null);
    assert.equal(storage.getUserByToken(login.token), null);
    assert.equal(storage.listSavedLists(user.id).length, 0);
    assert.equal(storage.listAlerts(user.id).length, 0);
    assert.throws(() => storage.loginUser("kelly@exemplo.com", "segredo123"));
  } finally {
    rmSync(dbPath, { force: true });
  }
});

test("desafio anti-robô valida resposta correta, rejeita incorreta e impede replay", () => {
  const challenge = createAntiBotChallenge();
  assert.match(challenge.prompt, /^Quanto é \d+ [+\u2212] \d+\?$/);

  const expectedAnswer = challenge.challengeToken.split(".")[0];
  const wrongAnswer = String(Number(expectedAnswer) + 1);

  assert.equal(verifyAntiBotChallenge(challenge.challengeToken, wrongAnswer).ok, false);
  assert.equal(verifyAntiBotChallenge(challenge.challengeToken, expectedAnswer).ok, true);
  // Replay bloqueado
  assert.equal(verifyAntiBotChallenge(challenge.challengeToken, expectedAnswer).ok, false);
});

test("rate limit bloqueia excesso de tentativas", () => {
  const key = `test-rl-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  const blocked = checkRateLimit(key, 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
});
