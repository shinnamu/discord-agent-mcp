import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const API = "https://discord.com/api/v10";
const USER_AGENT = "discord-agent-mcp (https://github.com/shinnamu/discord-agent-mcp, 0.1.0)";
const MAX_CHUNK_LIMIT = 2000;
const MAX_ATTACHMENTS = 10;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const SUPPRESS_NOTIFICATIONS = 1 << 12;

export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  guild_id?: string;
}

export interface DiscordAttachment {
  id: string;
  filename: string;
  size: number;
  url: string;
  content_type?: string;
}

export interface DiscordReaction {
  count: number;
  emoji: { id: string | null; name: string | null };
}

export interface DiscordMessage {
  id: string;
  channel_id: string;
  content: string;
  timestamp: string;
  author: { id: string; username: string; bot?: boolean };
  attachments?: DiscordAttachment[];
  reactions?: DiscordReaction[];
  pinned?: boolean;
}

export interface PostOptions {
  files?: string[];
  replyTo?: string;
  silent?: boolean;
  guildId?: string;
}

export function chunkText(text: string, limit = MAX_CHUNK_LIMIT): string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > 0) {
    if (rest.length <= limit) {
      chunks.push(rest);
      break;
    }
    const nl = rest.lastIndexOf("\n", limit);
    const cut = nl > 0 ? nl : limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, "");
  }
  return chunks;
}

export function formatReactionEmoji(emoji: string): string {
  const trimmed = emoji.trim();
  const custom = /^<a?:([^:>]+):(\d+)>$/.exec(trimmed);
  if (custom) return `${encodeURIComponent(custom[1])}:${custom[2]}`;
  const raw = /^([^:>]+):(\d+)$/.exec(trimmed);
  if (raw) return `${encodeURIComponent(raw[1])}:${raw[2]}`;
  return encodeURIComponent(trimmed);
}

/**
 * Lean Discord REST API v10 client.
 *
 * REST endpoints:
 * - GET    /users/@me
 * - GET    /guilds/{guild_id}/channels
 * - GET    /channels/{id}
 * - GET    /channels/{id}/messages?limit={n}
 * - GET    /channels/{id}/messages/{message_id}
 * - POST   /channels/{id}/messages (JSON or multipart/form-data for files)
 * - PUT    /channels/{id}/messages/{id}/reactions/{emoji}/@me
 * - GET    /channels/{id}/pins
 * - PUT    /channels/{id}/pins/{message_id}
 * - DELETE /channels/{id}/pins/{message_id}
 */
export class DiscordClient {
  constructor(private token: string, private guildId?: string) {
    if (!token) throw new Error("DISCORD_BOT_TOKEN is required");
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${this.token}`,
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Discord API ${res.status} ${method} ${path}: ${text}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  private async reqForm<T>(method: string, path: string, form: FormData): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${this.token}`,
        "User-Agent": USER_AGENT,
      },
      body: form,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Discord API ${res.status} ${method} ${path}: ${text}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async listChannels(guildId?: string): Promise<DiscordChannel[]> {
    const g = guildId ?? this.guildId;
    if (!g) throw new Error("guild_id required (set DISCORD_GUILD_ID or pass guild_id)");
    return this.req<DiscordChannel[]>("GET", `/guilds/${g}/channels`);
  }

  /** Accepts a channel ID, a #name, or a plain name (case-insensitive, Unicode-safe). */
  async resolveChannel(ref: string, guildId?: string): Promise<DiscordChannel> {
    if (/^\d{5,}$/.test(ref)) return this.req<DiscordChannel>("GET", `/channels/${ref}`);
    const wanted = ref.replace(/^#/, "").trim().toLowerCase();
    const match = (await this.listChannels(guildId)).find((c) => c.name.toLowerCase() === wanted);
    if (!match) throw new Error(`No channel named "${ref}" in guild`);
    return match;
  }

  async readMessages(channel: string, limit = 20, guildId?: string): Promise<DiscordMessage[]> {
    const ch = await this.resolveChannel(channel, guildId);
    const n = Math.min(Math.max(limit, 1), 100);
    return this.req<DiscordMessage[]>("GET", `/channels/${ch.id}/messages?limit=${n}`);
  }

  async sendMessage(channel: string, content: string, guildId?: string): Promise<DiscordMessage> {
    const ch = await this.resolveChannel(channel, guildId);
    return this.req<DiscordMessage>("POST", `/channels/${ch.id}/messages`, { content });
  }

  async whoami(): Promise<{ id: string; username: string }> {
    return this.req("GET", "/users/@me");
  }

  async postTo(channel: string, content: string, options: PostOptions = {}): Promise<DiscordMessage[]> {
    const files = options.files ?? [];
    if (files.length > MAX_ATTACHMENTS) {
      throw new Error(`Discord allows max ${MAX_ATTACHMENTS} attachments per message`);
    }
    if (!content && files.length === 0) {
      throw new Error("content or files is required");
    }
    for (const filePath of files) {
      const info = await stat(filePath);
      if (!info.isFile()) throw new Error(`Attachment is not a file: ${filePath}`);
      if (info.size > MAX_ATTACHMENT_BYTES) {
        throw new Error(`Attachment exceeds 25MB limit: ${filePath}`);
      }
    }

    const ch = await this.resolveChannel(channel, options.guildId);
    const chunks = content ? chunkText(content, MAX_CHUNK_LIMIT) : [""];
    const sent: DiscordMessage[] = [];

    for (let i = 0; i < chunks.length; i += 1) {
      const payload: Record<string, unknown> = {};
      if (chunks[i]) payload.content = chunks[i];
      if (i === 0 && options.replyTo) {
        payload.message_reference = { message_id: options.replyTo, fail_if_not_exists: false };
      }
      if (options.silent) payload.flags = SUPPRESS_NOTIFICATIONS;

      if (i === 0 && files.length > 0) {
        const form = new FormData();
        payload.attachments = files.map((filePath, idx) => ({ id: idx, filename: basename(filePath) }));
        form.append("payload_json", JSON.stringify(payload));
        for (let idx = 0; idx < files.length; idx += 1) {
          const data = await readFile(files[idx]);
          form.append(`files[${idx}]`, new Blob([data]), basename(files[idx]));
        }
        sent.push(await this.reqForm<DiscordMessage>("POST", `/channels/${ch.id}/messages`, form));
      } else {
        sent.push(await this.req<DiscordMessage>("POST", `/channels/${ch.id}/messages`, payload));
      }
    }
    return sent;
  }

  async reply(channel: string, content: string, options: PostOptions = {}): Promise<DiscordMessage[]> {
    return this.postTo(channel, content, options);
  }

  /** PUT /channels/{id}/messages/{id}/reactions/{emoji}/@me */
  async react(channel: string, messageId: string, emoji: string, guildId?: string): Promise<void> {
    const ch = await this.resolveChannel(channel, guildId);
    const encoded = formatReactionEmoji(emoji);
    await this.req<void>("PUT", `/channels/${ch.id}/messages/${messageId}/reactions/${encoded}/@me`);
  }

  /** Fetch messages oldest-first (optionally pinned-only). */
  async fetchMessages(
    channel: string,
    limit = 20,
    options: { pinnedOnly?: boolean; guildId?: string } = {},
  ): Promise<DiscordMessage[]> {
    const n = Math.min(Math.max(limit, 1), 100);
    if (options.pinnedOnly) {
      const pins = await this.listPins(channel, options.guildId);
      return pins.slice(-n);
    }
    const msgs = await this.readMessages(channel, n, options.guildId);
    return [...msgs].reverse();
  }

  /** PUT /channels/{id}/pins/{message_id} */
  async pinMessage(channel: string, messageId: string, guildId?: string): Promise<void> {
    const ch = await this.resolveChannel(channel, guildId);
    await this.req<void>("PUT", `/channels/${ch.id}/pins/${messageId}`);
  }

  /** DELETE /channels/{id}/pins/{message_id} */
  async unpinMessage(channel: string, messageId: string, guildId?: string): Promise<void> {
    const ch = await this.resolveChannel(channel, guildId);
    await this.req<void>("DELETE", `/channels/${ch.id}/pins/${messageId}`);
  }

  /** GET /channels/{id}/pins (returned oldest-first). */
  async listPins(channel: string, guildId?: string): Promise<DiscordMessage[]> {
    const ch = await this.resolveChannel(channel, guildId);
    const raw = await this.req<DiscordMessage[] | { items?: { message: DiscordMessage }[] }>(
      "GET",
      `/channels/${ch.id}/pins`,
    );
    const list = Array.isArray(raw) ? raw : (raw.items?.map((i) => i.message) ?? []);
    return [...list].reverse();
  }

  /** GET /channels/{id}/messages/{message_id} */
  async getMessage(channel: string, messageId: string, guildId?: string): Promise<DiscordMessage> {
    const ch = await this.resolveChannel(channel, guildId);
    return this.req<DiscordMessage>("GET", `/channels/${ch.id}/messages/${messageId}`);
  }

  /** Download all attachments on a message into a local directory and return saved paths. */
  async downloadAttachments(
    channel: string,
    messageId: string,
    dir?: string,
    guildId?: string,
  ): Promise<string[]> {
    const msg = await this.getMessage(channel, messageId, guildId);
    const attachments = msg.attachments ?? [];
    if (attachments.length === 0) return [];

    const outDir = dir ?? process.env.DISCORD_ATTACHMENT_DIR ?? join(tmpdir(), "discord-agent-mcp-attachments");
    await mkdir(outDir, { recursive: true });
    const paths: string[] = [];

    for (const att of attachments) {
      if (att.size > MAX_ATTACHMENT_BYTES) {
        throw new Error(`Attachment too large: ${(att.size / 1024 / 1024).toFixed(1)}MB`);
      }
      const res = await fetch(att.url);
      if (!res.ok) {
        throw new Error(`Attachment download failed: HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const name = att.filename || att.id;
      const rawExt = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "bin";
      const ext = rawExt.replace(/[^a-zA-Z0-9]/g, "") || "bin";
      const outPath = join(outDir, `${Date.now()}-${att.id}.${ext}`);
      await writeFile(outPath, buf);
      paths.push(outPath);
    }
    return paths;
  }
}
