import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { TEST_PASSWORD } from "./test-db";

export { TEST_PASSWORD };
export const app = createApp();
export const ORIGIN = config.WEB_ORIGIN;

/** A supertest agent that keeps cookies, signed in as `email`. */
export async function signIn(email: string) {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/login")
    .set("Origin", ORIGIN)
    .send({ email, password: TEST_PASSWORD });
  if (res.status !== 200)
    throw new Error(
      `Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`,
    );
  return agent;
}

export const ACCOUNTS = {
  vendor: "vendor@bluewater.example",
  buyer: "buyer@harbor-point.example",
  otherBuyer: "buyer@ridgeview.example",
  admin: "admin@harbor-point.example",
};
