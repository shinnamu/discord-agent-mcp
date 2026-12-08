import { DiscordClient } from "./discord.js";

const token = process.env.DISCORD_BOT_TOKEN ?? "";
const guild = process.env.DISCORD_GUILD_ID || undefined;

try {
  const client = new DiscordClient(token, guild);
  const me = await client.whoami();
  console.log(`OK bot=${me.username} (${me.id})`);
  if (guild) {
    const chans = await client.listChannels();
    console.log(`OK channels=${chans.length}`);
  }
  process.exit(0);
} catch (e) {
  console.error("FAIL", e instanceof Error ? e.message : e);
  process.exit(1);
}
