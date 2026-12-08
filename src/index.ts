#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DiscordClient } from "./discord.js";

const token = process.env.DISCORD_BOT_TOKEN ?? "";
const defaultGuild = process.env.DISCORD_GUILD_ID || undefined;
const discord = new DiscordClient(token, defaultGuild);

const server = new McpServer({ name: "discord-agent-mcp", version: "0.1.0" });

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
});
const fail = (e: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }],
});

server.tool("discord_whoami", "Show the bot identity behind the token.", {}, async () => {
  try { return text(await discord.whoami()); } catch (e) { return fail(e); }
});

server.tool("discord_list_channels", "List channels in a guild.", {
  guild_id: z.string().optional().describe("Defaults to DISCORD_GUILD_ID"),
}, async ({ guild_id }) => {
  try {
    const chans = await discord.listChannels(guild_id);
    return text(chans.map((c) => ({ id: c.id, name: c.name, type: c.type })));
  } catch (e) { return fail(e); }
});

server.tool("discord_read_messages", "Read recent messages from a channel (ID, #name, or name).", {
  channel: z.string().describe("Channel ID, #name, or name such as cozy or 어사이드"),
  limit: z.number().int().min(1).max(100).optional().describe("Default 20"),
  guild_id: z.string().optional(),
}, async ({ channel, limit, guild_id }) => {
  try {
    const msgs = await discord.readMessages(channel, limit ?? 20, guild_id);
    return text(msgs.map((m) => ({ id: m.id, author: m.author.username, content: m.content, timestamp: m.timestamp })));
  } catch (e) { return fail(e); }
});

server.tool("discord_send_message", "Send a message to a channel (ID, #name, or name).", {
  channel: z.string(),
  content: z.string().min(1).max(2000),
  guild_id: z.string().optional(),
}, async ({ channel, content, guild_id }) => {
  try {
    const m = await discord.sendMessage(channel, content, guild_id);
    return text({ sent: true, id: m.id, channel_id: m.channel_id });
  } catch (e) { return fail(e); }
});

if (!token) {
  console.error("DISCORD_BOT_TOKEN is not set; tools will fail until it is.");
}

await server.connect(new StdioServerTransport());
