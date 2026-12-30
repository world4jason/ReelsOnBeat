#!/bin/sh
# Use just this project's MCP settings, including on hosts that don't load nested configs.
set -eu
cd "$(dirname "$0")/.."
exec codex -c "mcp_servers.reelsonbeat={command='node',args=['scripts/studio-mcp.mjs'],cwd='$PWD',tool_timeout_sec=960}" \
  -c "mcp_servers.remocn={url='https://remocn.dev/mcp',enabled_tools=['search_components']}" "$@"
