import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { LocalStorage } from "../src/storage.ts";

test("registerUser, loginUser e deleteAccount removem conta, sessões, listas e alertas", () => {
  const dbPath = join(tmpdir(), `comparador-auth-test-${Date.now()}.sqlite`);
  try {
    const storage = new LocalStorage(dbPath);
    const { user, token } = storage.registerUser({
      name: "Kelly",
      email: "kelly@exemplo.com",
      password: "segredo123",
      defaultCep: "01310-100",
    });

    assert.equal(user.email, "kelly@exemplo.com");
    assert.equal(storage.getUserByToken(token)?.id, user.id);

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

    assert.equal(storage.getUserByToken(token), null);
    assert.equal(storage.getUserByToken(login.token), null);
    assert.equal(storage.listSavedLists(user.id).length, 0);
    assert.equal(storage.listAlerts(user.id).length, 0);
    assert.throws(() => storage.loginUser("kelly@exemplo.com", "segredo123"));
  } finally {
    rmSync(dbPath, { force: true });
  }
});
