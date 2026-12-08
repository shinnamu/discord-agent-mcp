# discord-agent-mcp

![discord-agent-mcp architecture](./assets/architecture.png)

Lean Discord MCP server (TypeScript, ESM, stdio) built on `@modelcontextprotocol/sdk` and the Discord REST v10 API for Poke and Aside agents.

## Tools

### Core

| Tool | Purpose |
|---|---|
| `discord_whoami` | Inspect the authenticated bot user |
| `discord_list_channels` | List channels in the configured guild |
| `discord_read_messages` | Read recent messages from a channel |
| `discord_send_message` | Send a message to a channel |

### Extended

| Tool | Purpose |
|---|---|
| `post_to` | Post a message to a target channel |
| `reply` | Reply to a specific message |
| `react` | Add an emoji reaction to a message |
| `fetch_messages` | Fetch message history with direction/limit |
| `pin_message` | Pin a message in a channel |
| `unpin_message` | Unpin a message in a channel |
| `list_pins` | List pinned messages in a channel |
| `download_attachment` | Download a message attachment locally |

Channels can be passed as an ID, `#name`, or plain name (for example `cozy` or `어사이드`).

## Discord REST v10 endpoints used

- `GET /users/@me`, `GET /guilds/{guild_id}/channels`, `GET /channels/{id}`
- `GET /channels/{id}/messages?limit={n}`, `GET /channels/{id}/messages/{message_id}`, `POST /channels/{id}/messages`
- `PUT /channels/{id}/messages/{id}/reactions/{emoji}/@me`
- `GET /channels/{id}/pins`, `PUT /channels/{id}/pins/{message_id}`, `DELETE /channels/{id}/pins/{message_id}`

## Setup

```sh
npm install
npm run build
# Set DISCORD_BOT_TOKEN (and optionally DISCORD_GUILD_ID)
npm run health
node dist/index.js
```

## MCP client config

```json
{
  "mcpServers": {
    "discord": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/discord-agent-mcp/dist/index.js"],
      "env": {
        "DISCORD_BOT_TOKEN": "...",
        "DISCORD_GUILD_ID": "..."
      }
    }
  }
}
```

## Related repositories

- [shinnamu/aside-kit](https://github.com/shinnamu/aside-kit): Dependency-free parts kit for a local Aside workflow (`order/`, `pulse/`, `panel/`)
- [shinnamu/aside-letta-brain](https://github.com/shinnamu/aside-letta-brain): Isolated-inbox MCP bridge connecting Aside Browser to Letta and Are.na taste curation
