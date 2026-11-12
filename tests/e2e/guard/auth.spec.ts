import { expect, test } from "@playwright/test";
import { TEST_PASSWORD } from "../helpers";

// Better-Auth rate-limits sign-in; keep attempts spaced.
const pause = () => new Promise((r) => setTimeout(r, 12_000));
const signIn = (request: import("@playwright/test").APIRequestContext, email: string) =>
  request.post("/api/auth/sign-in/email", {
    data: { email, password: TEST_PASSWORD },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });

test.describe.configure({ mode: "serial" });

test("inactive user cannot sign in (Q-22/Q-23)", async ({ request }) => {
  await pause();
  const res = await signIn(request, "former.a@test.local");
  expect(res.status()).not.toBe(200);
});

test("SEC-004: inactive user cannot sign in with an upper-cased email", async ({ request }) => {
  await pause();
  const res = await signIn(request, "FORMER.a@test.local");
  expect(res.status()).not.toBe(200);
});

test("wrong password is rejected", async ({ request }) => {
  await pause();
  const res = await request.post("/api/auth/sign-in/email", {
    data: { email: "emp1.a@test.local", password: "definitely-wrong" },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });
  expect(res.status()).not.toBe(200);
});

test("AUTH-008: public sign-up endpoint is closed", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    data: { email: `e2e.signup.${Date.now()}@test.local`, password: "Sign-up-1234!", name: "E2E" },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });
  expect(res.status()).not.toBe(200);
});
