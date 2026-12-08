import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DiscordClient, chunkText, formatReactionEmoji } from "../dist/discord.js";

function withMockFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve().then(fn).finally(() => {
    globalThis.fetch = orig;
  });
}

const jsonRes = (body, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: status === 204 ? {} : { "content-type": "application/json" },
  });

test("throws without token", () => {
  assert.throws(() => new DiscordClient(""), /DISCORD_BOT_TOKEN/);
});

test("constructs with token", () => {
  assert.ok(new DiscordClient("x"));
});

test("chunkText splits on newline within limit", () => {
  assert.deepEqual(chunkText("short", 10), ["short"]);
  assert.deepEqual(chunkText("aaaa\nbbbb\ncccc", 9), ["aaaa\nbbbb", "cccc"]);
  assert.deepEqual(chunkText("abcdefghij", 4), ["abcd", "efgh", "ij"]);
});

test("formatReactionEmoji handles Unicode and custom emoji", () => {
  assert.equal(formatReactionEmoji("👍"), encodeURIComponent("👍"));
  assert.equal(formatReactionEmoji("<:party:12345>"), "party:12345");
  assert.equal(formatReactionEmoji("<a:wave:999>"), "wave:999");
  assert.equal(formatReactionEmoji("star:42"), "star:42");
});

test("fetchMessages returns oldest-first and supports pinnedOnly", async () => {
  const calls = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), method: init?.method });
    if (String(url).endsWith("/channels/123456")) {
      return jsonRes({ id: "123456", name: "general", type: 0 });
    }
    if (String(url).includes("/messages?limit=")) {
      return jsonRes([
        { id: "2", channel_id: "123456", content: "newer", timestamp: "2026-01-02", author: { id: "1", username: "a" } },
        { id: "1", channel_id: "123456", content: "older", timestamp: "2026-01-01", author: { id: "1", username: "a" } },
      ]);
    }
    if (String(url).endsWith("/channels/123456/pins")) {
      return jsonRes([
        { id: "9", channel_id: "123456", content: "pin2", timestamp: "2026-01-02", author: { id: "1", username: "a" } },
        { id: "8", channel_id: "123456", content: "pin1", timestamp: "2026-01-01", author: { id: "1", username: "a" } },
      ]);
    }
    throw new Error(`unexpected fetch: ${url}`);
  }, async () => {
    const client = new DiscordClient("tok");
    const msgs = await client.fetchMessages("123456", 10);
    assert.deepEqual(msgs.map((m) => m.id), ["1", "2"]);

    const pins = await client.fetchMessages("123456", 10, { pinnedOnly: true });
    assert.deepEqual(pins.map((m) => m.id), ["8", "9"]);
  });
  assert.ok(calls.some((c) => c.method === "GET" && c.url.endsWith("/channels/123456/pins")));
});

test("pin, unpin, react hit expected REST endpoints", async () => {
  const calls = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), method: init?.method });
    if (String(url).endsWith("/channels/123456")) {
      return jsonRes({ id: "123456", name: "general", type: 0 });
    }
    return jsonRes(null, 204);
  }, async () => {
    const client = new DiscordClient("tok");
    await client.pinMessage("123456", "777");
    await client.unpinMessage("123456", "777");
    await client.react("123456", "777", "<:ok:555>");
  });
  assert.ok(calls.some((c) => c.method === "PUT" && c.url.endsWith("/channels/123456/pins/777")));
  assert.ok(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/channels/123456/pins/777")));
  assert.ok(calls.some((c) => c.method === "PUT" && c.url.endsWith("/channels/123456/messages/777/reactions/ok:555/@me")));
});

test("postTo and reply support message_reference and multipart file upload", async () => {
  const dir = await mkdtemp(join(tmpdir(), "discord-mcp-test-"));
  const file = join(dir, "note.txt");
  await writeFile(file, "hello file");
  const seen = [];
  try {
    await withMockFetch(async (url, init) => {
      if (String(url).endsWith("/channels/123456")) {
        return jsonRes({ id: "123456", name: "general", type: 0 });
      }
      seen.push({ url: String(url), method: init?.method, body: init?.body });
      return jsonRes({ id: "901", channel_id: "123456", content: "ok", timestamp: "2026-01-01", author: { id: "1", username: "bot" } });
    }, async () => {
      const client = new DiscordClient("tok");
      await client.reply("123456", "hi", { replyTo: "500" });
      await client.postTo("123456", "with file", { files: [file] });
    });
    assert.equal(seen.length, 2);
    const replyPayload = JSON.parse(seen[0].body);
    assert.deepEqual(replyPayload.message_reference, { message_id: "500", fail_if_not_exists: false });
    assert.ok(seen[1].body instanceof FormData);
    assert.ok(seen[1].body.get("files[0]"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("downloadAttachments saves attachments locally and returns paths", async () => {
  const dir = await mkdtemp(join(tmpdir(), "discord-mcp-dl-"));
  try {
    await withMockFetch(async (url) => {
      if (String(url).endsWith("/channels/123456")) {
        return jsonRes({ id: "123456", name: "general", type: 0 });
      }
      if (String(url).endsWith("/channels/123456/messages/888")) {
        return jsonRes({
          id: "888",
          channel_id: "123456",
          content: "",
          timestamp: "2026-01-01",
          author: { id: "1", username: "u" },
          attachments: [{ id: "att1", filename: "sample.txt", size: 5, url: "https://cdn.example/sample.txt" }],
        });
      }
      if (String(url) === "https://cdn.example/sample.txt") {
        return new Response("hello", { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }, async () => {
      const client = new DiscordClient("tok");
      const paths = await client.downloadAttachments("123456", "888", dir);
      assert.equal(paths.length, 1);
      assert.ok(paths[0].startsWith(dir));
      assert.ok(paths[0].endsWith("-att1.txt"));
      assert.equal(await readFile(paths[0], "utf8"), "hello");
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
