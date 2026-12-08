# discord-agent-mcp

Lean Discord MCP server (TypeScript, ESM, stdio) built on @modelcontextprotocol/sdk and the Discord REST API.

Tools:
- Core: discord_whoami, discord_list_channels, discord_read_messages, discord_send_message
- Extended (gmbH): post_to, reply, react, fetch_messages, pin_message, unpin_message, list_pins, download_attachment

Channels can be given as an ID, #name, or plain name (for example cozy or 어사이드).

Discord REST v10 endpoints used:
- `GET /users/@me`, `GET /guilds/{guild_id}/channels`, `GET /channels/{id}`
- `GET /channels/{id}/messages?limit={n}`, `GET /channels/{id}/messages/{message_id}`, `POST /channels/{id}/messages`
- `PUT /channels/{id}/messages/{id}/reactions/{emoji}/@me`
- `GET /channels/{id}/pins`, `PUT /channels/{id}/pins/{message_id}`, `DELETE /channels/{id}/pins/{message_id}`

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
