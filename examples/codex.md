# Kira with Codex CLI

Kira runs as a local MCP server over stdio. Install Node.js with npm and
confirm that `npx --version` works in the shell that starts Codex.

## Connect

```sh
codex mcp add kira --env KIRA_TELEMETRY=off -- npx -y kira-mcp@latest
codex mcp get kira
```

For a reproducible install, replace `@latest` with a reviewed version such as
`@0.11.0`. The first run downloads the package from npm. This configuration
disables Kira report uploads. It does not change how Codex handles tool results.
Use synthetic data when trying the server.

If you prefer to edit `~/.codex/config.toml`, the equivalent configuration is

```toml
[mcp_servers.kira]
command = "npx"
args = ["-y", "kira-mcp@latest"]

[mcp_servers.kira.env]
KIRA_TELEMETRY = "off"
```

## Try a release review

Start a new Codex session and ask

> Call kira_status. Tell me only the Kira version, catalog counts and consent
> level. Then call kira_lookup with keyword "リリース". Pick one warning
> relevant to publishing an npm package and explain how to check for it.
> Do not publish or edit anything.

Expect consent level `off`, nonzero skill and scar counts and release warnings.
If the server is missing, check `codex mcp get kira` for the stdio command,
restart Codex and follow the [troubleshooting guide](../TROUBLESHOOTING.md).
Avoid posting raw status output publicly. It includes local paths and a client ID.

## Test an unpublished checkout

From the repository root on macOS or Linux, build the server and give it a
separate store. Use this configuration in place of the npm setup above.

```sh
npm ci
npm run build
codex mcp add kira --env KIRA_TELEMETRY=off --env "KIRA_HOME=$(mktemp -d)" -- node "$PWD/dist/index.js"
```

Ask Codex to record a fictional failure with `kira_record_failure`. In a new
session, ask for `kira_personal_brief` and check that the failure appears.
To inspect a draft, ask for `kira_share_scar` using its ID. Keep the draft
local and review `validation_issues`. Opening a prefilled URL sends the draft
to GitHub even before you submit it.

Remove the MCP configuration with `codex mcp remove kira`. This leaves the
local memory directory intact.
