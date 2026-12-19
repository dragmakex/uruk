#!/bin/sh
# Host-native CLI adapter for Urukai — for agent hosts that cannot act as MCP
# clients but can run shell commands as tools.
#
# Usage:
#   URUKAI_BIN=/path/to/urukai urukai-cli.sh <command> [args...]
#
# Commands (mirror the `urukai` CLI exactly, JSON on stdout):
#   start    --question '...' [--depth low|medium|high|extra-high|max] [--max-calls N]
#   status   RUN_ID
#   pause    RUN_ID
#   resume   RUN_ID
#   cancel   RUN_ID
#   result   RUN_ID
#   mcp      (run the stdio MCP server — only useful if your host speaks MCP)
#
# Environment:
#   URUKAI_BIN      path to the urukai executable (default: urukai on PATH)
#   URUKAI_PROJECT  optional project directory, passed as --project
#
# URUK_PROVIDER_URL / URUK_MODEL (required) and URUK_API_KEY (optional) must
# be set in the environment that launches this adapter; the adapter itself
# never holds or reads credentials.
set -eu

URUKAI_BIN="${URUKAI_BIN:-urukai}"
URUKAI_PROJECT="${URUKAI_PROJECT:-}"

if [ $# -eq 0 ]; then
    echo "usage: urukai-cli.sh <start|status|pause|resume|cancel|result|mcp> [args...]" >&2
    exit 2
fi

CMD="$1"
shift

case "$CMD" in
    start|status|pause|resume|cancel|result|mcp)
        ;;
    help|--help|-h)
        echo "commands: start --question '...' [--depth D] [--max-calls N] | status|pause|resume|cancel|result RUN_ID | mcp"
        exit 0
        ;;
    *)
        echo "urukai-cli.sh: unknown command '$CMD'" >&2
        exit 2
        ;;
esac

if [ -n "$URUKAI_PROJECT" ]; then
    exec "$URUKAI_BIN" --project "$URUKAI_PROJECT" "$CMD" "$@"
fi
exec "$URUKAI_BIN" "$CMD" "$@"
