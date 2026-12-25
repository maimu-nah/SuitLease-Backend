const { test } = require("node:test");
const assert = require("node:assert/strict");
const credential = require("../src/config/firebase");

test("incomplete Firebase settings fail without exposing key material", () => {
  assert.throws(
    () => credential({ FIREBASE_PRIVATE_KEY: "private-value" }),
    (error) =>
      error.message.includes("FIREBASE_CLIENT_EMAIL") &&
      !error.message.includes("private-value"),
  );
});

test("individual Firebase settings support escaped and multiline private keys", () => {
  const { generateKeyPairSync } = require("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  for (const key of [privateKey, privateKey.replaceAll("\n", "\\n")]) {
    const result = credential({
      FIREBASE_PROJECT_ID: "demo-project",
      FIREBASE_CLIENT_EMAIL: "demo@example.org",
      FIREBASE_PRIVATE_KEY: key,
    });
    assert.equal(typeof result.getAccessToken, "function");
  }
});
