# discord-agent-mcp

Lean Discord MCP server (TypeScript, ESM, stdio) built on @modelcontextprotocol/sdk and the Discord REST API.

Tools: discord_whoami, discord_list_channels, discord_read_messages, discord_send_message. Channels can be given as an ID, #name, or plain name (for example cozy or 어사이드).

Setup:
1. npm install
2. npm run build
3. Set DISCORD_BOT_TOKEN (and optionally DISCORD_GUILD_ID).
4. npm run health
5. Run with node dist/index.js (stdio MCP transport).

MCP client config:
{
  "mcpServers": {
    "discord": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/discord-agent-mcp/dist/index.js"],
      "env": { "DISCORD_BOT_TOKEN": "...", "DISCORD_GUILD_ID": "..." }
    }
  }
}
