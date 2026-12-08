const API = "https://discord.com/api/v10";

export interface DiscordChannel {
  id: string;
  name: string;
  type: number;
  guild_id?: string;
}

export interface DiscordMessage {
  id: string;
  channel_id: string;
  content: string;
  timestamp: string;
  author: { id: string; username: string; bot?: boolean };
}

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
        "User-Agent": "discord-agent-mcp (https://github.com/shinnamu/discord-agent-mcp, 0.1.0)",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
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
}
