#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DiscordClient, type DiscordMessage } from "./discord.js";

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
const formatMessage = (m: DiscordMessage) => ({
  id: m.id,
  author: m.author.username,
  content: m.content,
  timestamp: m.timestamp,
  ...(m.attachments?.length
    ? { attachments: m.attachments.map((a) => ({ id: a.id, filename: a.filename, size: a.size })) }
    : {}),
  ...(m.reactions?.length
    ? { reactions: m.reactions.map((r) => `${r.emoji.name ?? r.emoji.id}x${r.count}`) }
    : {}),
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

server.tool("post_to", "Post a message to a channel (ID, #name, or name) with auto-chunking and optional file attachments.", {
  channel: z.string().describe("Channel ID, #name, or name"),
  content: z.string().describe("Message content (split automatically if over 2000 chars)"),
  files: z.array(z.string()).optional().describe("Optional local file paths to attach (max 10, 25MB each)"),
  silent: z.boolean().optional().describe("Send without push notifications"),
  guild_id: z.string().optional(),
}, async ({ channel, content, files, silent, guild_id }) => {
  try {
    const msgs = await discord.postTo(channel, content, { files, silent, guildId: guild_id });
    return text({ sent: true, count: msgs.length, ids: msgs.map((m) => m.id), channel_id: msgs[0]?.channel_id });
  } catch (e) { return fail(e); }
});

server.tool("reply", "Reply to a channel (optionally quote-replying to a specific message ID).", {
  channel: z.string().describe("Channel ID, #name, or name"),
  content: z.string().describe("Reply content (split automatically if over 2000 chars)"),
  reply_to: z.string().optional().describe("Optional message ID to quote-reply to"),
  files: z.array(z.string()).optional().describe("Optional local file paths to attach (max 10, 25MB each)"),
  silent: z.boolean().optional().describe("Send without push notifications"),
  guild_id: z.string().optional(),
}, async ({ channel, content, reply_to, files, silent, guild_id }) => {
  try {
    const msgs = await discord.reply(channel, content, { replyTo: reply_to, files, silent, guildId: guild_id });
    return text({ sent: true, count: msgs.length, ids: msgs.map((m) => m.id), channel_id: msgs[0]?.channel_id });
  } catch (e) { return fail(e); }
});

server.tool("react", "Add an emoji reaction to a message (Unicode or <:name:id>).", {
  channel: z.string().describe("Channel ID, #name, or name"),
  message_id: z.string().describe("Message ID"),
  emoji: z.string().describe("Unicode emoji or custom <:name:id> emoji"),
  guild_id: z.string().optional(),
}, async ({ channel, message_id, emoji, guild_id }) => {
  try {
    await discord.react(channel, message_id, emoji, guild_id);
    return text({ reacted: true, message_id, emoji });
  } catch (e) { return fail(e); }
});

server.tool("fetch_messages", "Fetch recent messages from a channel, oldest-first with message IDs.", {
  channel: z.string().describe("Channel ID, #name, or name"),
  limit: z.number().int().min(1).max(100).optional().describe("Default 20, max 100"),
  pinned_only: z.boolean().optional().describe("Fetch only pinned messages"),
  guild_id: z.string().optional(),
}, async ({ channel, limit, pinned_only, guild_id }) => {
  try {
    const msgs = await discord.fetchMessages(channel, limit ?? 20, { pinnedOnly: pinned_only, guildId: guild_id });
    return text(msgs.map(formatMessage));
  } catch (e) { return fail(e); }
});

server.tool("pin_message", "Pin a message in a channel (Discord holds up to 50 pins per channel).", {
  channel: z.string().describe("Channel ID, #name, or name"),
  message_id: z.string().describe("Message ID"),
  guild_id: z.string().optional(),
}, async ({ channel, message_id, guild_id }) => {
  try {
    await discord.pinMessage(channel, message_id, guild_id);
    return text({ pinned: true, message_id });
  } catch (e) { return fail(e); }
});

server.tool("unpin_message", "Unpin a message from a channel.", {
  channel: z.string().describe("Channel ID, #name, or name"),
  message_id: z.string().describe("Message ID"),
  guild_id: z.string().optional(),
}, async ({ channel, message_id, guild_id }) => {
  try {
    await discord.unpinMessage(channel, message_id, guild_id);
    return text({ unpinned: true, message_id });
  } catch (e) { return fail(e); }
});

server.tool("list_pins", "List pinned messages in a channel, oldest-first with message IDs.", {
  channel: z.string().describe("Channel ID, #name, or name"),
  guild_id: z.string().optional(),
}, async ({ channel, guild_id }) => {
  try {
    const msgs = await discord.listPins(channel, guild_id);
    return text(msgs.map(formatMessage));
  } catch (e) { return fail(e); }
});

server.tool("download_attachment", "Download attachments from a message to a local directory and return saved paths.", {
  channel: z.string().describe("Channel ID, #name, or name"),
  message_id: z.string().describe("Message ID"),
  dir: z.string().optional().describe("Local directory to save attachments (defaults to DISCORD_ATTACHMENT_DIR or temp dir)"),
  guild_id: z.string().optional(),
}, async ({ channel, message_id, dir, guild_id }) => {
  try {
    const paths = await discord.downloadAttachments(channel, message_id, dir, guild_id);
    return text(paths.length > 0 ? { paths } : { paths: [], note: "(no attachments on that message)" });
  } catch (e) { return fail(e); }
});

if (!token) {
  console.error("DISCORD_BOT_TOKEN is not set; tools will fail until it is.");
}

await server.connect(new StdioServerTransport());
