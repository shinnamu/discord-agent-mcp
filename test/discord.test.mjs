import { test } from "node:test";
import assert from "node:assert/strict";
import { DiscordClient } from "../dist/discord.js";

test("throws without token", () => {
  assert.throws(() => new DiscordClient(""), /DISCORD_BOT_TOKEN/);
});

test("constructs with token", () => {
  assert.ok(new DiscordClient("x"));
});
