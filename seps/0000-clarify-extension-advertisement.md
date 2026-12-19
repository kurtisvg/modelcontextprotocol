# SEP-0000: Clarifying Extension Advertisement

- **Type**: Standards Track
- **Created**: 2026-12-18
- **Author(s)**: Kurtis Van Gent (@kurtisvg), Gabriel Zimmerman (@gjz22)
- **Sponsor**: None
- **PR**: https://github.com/modelcontextprotocol/modelcontextprotocol/pull/{NUMBER}
- **Related**: [SEP-2127](./2127-mcp-server-cards.md), [SEP-2133](./2133-extensions.md), [SEP-2484](./2484-conformance-tests-required-for-final-seps.md), [SEP-2575](./2575-stateless-mcp.md), [SEP-2640](./2640-skills-extension.md), [SEP-2663](./2663-tasks-extension.md), [SEP-3392](./3392-extension-lifecycle.md), [SEP-3415](./3415-events-extension.md)

## Abstract

This SEP makes extension capability advertisement mandatory and bidirectional across the Model Context Protocol. Today, the core specification states that peers can negotiate optional extensions, but it does not require clients and servers to advertise every extension they support. It also refers to a single settings object per extension, leaves per-request capability scoping in stateless requests under-specified, gives clients no response-level signal of which extensions were active, and leaves Experimental and Beta `revision` mismatch handling non-normative.

This proposal amends [SEP-2133](./2133-extensions.md) and [SEP-3392](./3392-extension-lifecycle.md), and updates `docs/specification/draft/` and `schema/draft/schema.ts` for the next protocol revision following `2026-07-28`:

1. Any client or server that enables an MCP extension for JSON-RPC interactions **MUST** advertise it in `capabilities.extensions`.
2. In modern protocol revisions, clients **MUST** include every active capability in `_meta["io.modelcontextprotocol/clientCapabilities"]` (both core capabilities and `extensions`) on every request, regardless of whether that request is specific to that capability or extension or not.
3. Servers **MUST** echo mutually negotiated extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` whenever at least one extension is active for a response.
4. Every extension specification **MUST** define separate client and server settings schemas, and peers **MUST NOT** send properties defined only for the opposite role.
5. Peers **MUST NOT** assume an extension is supported unless the other party advertises a compatible revision.

## Motivation

The current specification leaves five gaps in how peers advertise and negotiate extensions. Together, these gaps prevent servers from adapting responses reliably, leave clients unable to tell whether a response used an extension, and prevent extensions from evolving safely across revisions.

### 1. No normative advertisement requirement

`docs/specification/draft/basic/versioning.mdx#extension-negotiation` states that clients and servers "can negotiate support for optional extensions." It also requires a supporting party to revert to core behavior or reject the request when the other party does not support the extension. However, the specification never requires a client or server that supports an extension to advertise it in `capabilities.extensions`.

Because of this omission, extension specifications diverge:

- `io.modelcontextprotocol/tasks` ([SEP-2663](./2663-tasks-extension.md)) expects both client and server advertisement.
- `io.modelcontextprotocol/events` ([SEP-3415](./3415-events-extension.md)) states that servers advertise the extension while clients "may declare" it.
- `io.modelcontextprotocol/skills` ([SEP-2640](./2640-skills-extension.md)) specifies only server advertisement and omits client advertisement altogether.
- `io.modelcontextprotocol/oauth-client-credentials` marks server advertisement in `server/discover` optional, and `io.modelcontextprotocol/enterprise-managed-authorization` signals server support in OAuth authorization metadata rather than `server/discover`.

### 2. Ambiguous settings schema ownership

Both `versioning.mdx` and `docs/extensions/overview.mdx` state: "Each extension specifies the schema of its settings object." The singular phrasing obscures that clients and servers often need different settings. When an extension defines settings for one side and omits the other, implementers have no clear contract for what the other side should send.

### 3. Unclear per-request scoping in modern versions (`2026-07-28+`)

In stateless MCP (`2026-07-28` and later, introduced by [SEP-2575](./2575-stateless-mcp.md)), there is no `initialize` handshake and servers **MUST NOT** infer capabilities from prior requests. `docs/specification/draft/basic/index.mdx` describes `io.modelcontextprotocol/clientCapabilities` as "Client capabilities relevant to this request" (in both the Reserved keys table and the Per-request protocol fields table).

This phrasing creates ambiguity for both core capabilities and extensions. Implementers cannot tell whether a client should include a capability only on methods directly tied to it (such as `skills/list` for Skills or `tools/call` for elicitation), or on all requests (including `server/discover`, `tools/list`, and `resources/list`). If a client omits an active capability on `tools/list`, the server cannot adapt the tool list. For example, the server cannot hide a fallback tool when the client supports Skills natively, attach UI metadata for MCP Apps, or omit tools that require elicitation when the client cannot handle elicitation.

### 4. No response-level confirmation of active extensions

In modern MCP, `server/discover` is optional for core requests, and servers behind load balancers may run rolling upgrades across heterogeneous backends. When a client sends an extension on a core method such as `tools/list` or `tools/call`, the response often has no signal showing whether the server applied that extension or silently reverted to core behavior (for example, after an unsupported `revision` or a rolling-deploy node without the extension). Clients that skip `server/discover` also cannot observe server extension support in-band before calling follow-up extension methods (such as `tasks/get` after an inline `tools/call`).

### 5. Non-normative revision and breaking-change handling

[SEP-3392](./3392-extension-lifecycle.md) and `docs/extensions/overview.mdx` define how extensions evolve:

- **Experimental and Beta** extensions add or increment a `revision` string in their settings object on breaking changes so peers can detect mismatches.
- **Stable** extensions key behavior to the negotiated core protocol revision.

However, `versioning.mdx` does not specify these rules normatively, and `SEP-3392` uses `SHOULD` / `SHOULD NOT` rather than `MUST`. More fundamentally, a server cannot detect a client's extension revision or reject an incompatible client if the client does not advertise the extension.

### Real-world evidence from the Skills extension

The Skills extension (`io.modelcontextprotocol/skills`, defined in `modelcontextprotocol/ext-skills` at `specification/beta/skills.mdx` and summarized in `docs/extensions/skills/overview.mdx`) illustrates these gaps. Its specification defines only server advertisement (`capabilities.extensions["io.modelcontextprotocol/skills"]`, with optional `directoryRead: true`). It says nothing about client advertisement, and `specification/beta/skills.mdx` shows `"io.modelcontextprotocol/clientCapabilities": {}` in request examples.

Observations from the `evalstate/mcp-clients` dataset (through 2026-12-09, 45,922 raw records) show that clients advertise `io.modelcontextprotocol/skills` anyway, but without consistent structure:

| Observed client configuration                                                | Count |
| ---------------------------------------------------------------------------- | ----- |
| Distinct normalized client names advertising `skills` in `extensions`        | 80    |
| Client names observed sending `{}` as the settings object                    | 76    |
| Client names observed sending server-only `{"directoryRead": true}`          | 5     |
| Client names observed placing the key under `capabilities` or `experimental` | 2     |

The 80 clients include major hosts such as Claude.ai, GitHub Copilot, VS Code Agent Host, OpenCode, Kiro, and Glean. The `76` and `5` rows count observed configurations across those 80 normalized client names (a client name can appear in both rows across versions or builds).

Because client advertisement is unspecified, servers cannot rely on it to hide fallback tools or tailor responses. If `io.modelcontextprotocol/skills` later adds client capabilities or introduces a breaking Beta revision, servers will have no reliable mechanism to distinguish legacy clients from updated clients.

## Specification

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHALL**, **SHALL NOT**, **SHOULD**, **SHOULD NOT**, **RECOMMENDED**, **MAY**, and **OPTIONAL** in this document are to be interpreted as described in [BCP 14](https://www.rfc-editor.org/info/bcp14) ([RFC 2119](https://datatracker.ietf.org/doc/html/rfc2119), [RFC 8174](https://datatracker.ietf.org/doc/html/rfc8174)).

### Protocol Version Scope

This SEP distinguishes the **architectural era** from the **normative conformance boundary**:

- **Modern era (`2026-07-28` and later):** Protocol revisions using per-request `_meta` and `server/discover`.
- **Adopting revision (`draft` and later):** Because `2026-07-28` is already published as the Current specification, every new normative requirement (`MUST` / `MUST NOT`) in this SEP takes effect in the next protocol revision cut from `docs/specification/draft/` and later. Implementations speaking `2026-07-28` **SHOULD** follow these same rules for forward compatibility, without retroactively altering conformance for the published `2026-07-28` snapshot.
- **Legacy era (`2025-11-25` and earlier):** Published schemas for `2025-11-25` and earlier do not define `capabilities.extensions`, so core conformance for those revisions does not change. Dual-era implementations that carry `capabilities.extensions` through `initialize` **SHOULD** follow the same bilateral advertisement and role-separation rules.

This SEP amends [SEP-2133](./2133-extensions.md) (mandatory bilateral advertisement and separate client/server settings schemas) and [SEP-3392](./3392-extension-lifecycle.md) §Identifiers and compatibility (mandatory `revision` mismatch handling and mandatory distinct `revision` or identifier on breaking Experimental/Beta changes).

### 1. Mandatory Bilateral Advertisement

Every client and server that enables an MCP extension for MCP JSON-RPC interactions **MUST** advertise that extension in `capabilities.extensions`:

- **Clients** **MUST** advertise enabled extensions in `_meta["io.modelcontextprotocol/clientCapabilities"].extensions`.
- **Servers** **MUST** advertise enabled extensions in `result.capabilities.extensions` of the `server/discover` response, and **MUST** echo mutually negotiated extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` (see §3).

Additional placement and activation rules:

- **Canonical location:** In modern protocol revisions, implementations **MUST** place extension identifiers inside `capabilities.extensions` and **MUST NOT** place them directly under `capabilities` or under `capabilities.experimental`.
- **Identifier and value types:** As defined in `schema/draft/schema.ts` and `versioning.mdx`, extension identifiers **MUST** follow the [`_meta` key naming rules](https://modelcontextprotocol.io/specification/draft/basic/index#_meta) with a mandatory prefix, and every value in `extensions` **MUST** be a JSON object (`ExtensionSettings`).
- **Enabled-only advertisement:** Per [SEP-2133](./2133-extensions.md), extensions are disabled by default and require explicit opt-in. An implementation **MUST NOT** advertise an extension that is disabled by configuration or policy for the target peer or request.
- **Promotion to Core:** Per [SEP-3392](./3392-extension-lifecycle.md), once an extension moves into the core specification in protocol revision `R`, requests declaring `R` or later use core behavior unconditionally, and neither peer is required to advertise or require the extension. On requests declaring a revision earlier than `R`, this section's advertisement `MUST` applies whenever the extension is enabled.
- **Pre-connection and out-of-band HTTP extensions:** Extensions whose bootstrap runs over HTTP or OAuth metadata before any MCP JSON-RPC request (such as `io.modelcontextprotocol/oauth-client-credentials` and `io.modelcontextprotocol/enterprise-managed-authorization`, which use `WWW-Authenticate` or RFC 9728 / RFC 8414 metadata) **MAY** execute their pre-connection bootstrap prior to `server/discover` per their extension specifications. Once MCP JSON-RPC requests are exchanged, both peers **MUST** advertise the extension in `capabilities.extensions` if the extension participates in MCP JSON-RPC interactions. Pure out-of-band HTTP consumers that never open an MCP JSON-RPC exchange (such as catalog crawlers fetching `io.modelcontextprotocol/server-card`, [SEP-2127](./2127-mcp-server-cards.md)) have no JSON-RPC capability requirement.

### 2. Per-Request Scoping of `clientCapabilities`

In modern protocol revisions, MCP is stateless and servers **MUST NOT** infer capabilities from prior requests. This per-request scoping rule applies uniformly to all `io.modelcontextprotocol/clientCapabilities`, including both core capabilities (such as `elicitation`) and `extensions`.

- For a given client configuration and peer, a client **MUST** send the same set of enabled capabilities (both core capabilities and `extensions`) in `_meta["io.modelcontextprotocol/clientCapabilities"]` on **every request**, regardless of whether that request is specific to that capability or extension or not. This includes:
  - Discovery requests (`server/discover`)
  - Core listing, reading, completion, and subscription requests (`tools/list`, `resources/list`, `resources/templates/list`, `prompts/list`, `resources/read`, `prompts/get`, `completion/complete`, `subscriptions/listen`)
  - Core execution requests (`tools/call`)
  - Extension-defined requests (such as `skills/list` or `events/list`)
- A client **MAY** omit a capability or extension on a specific request only when it deliberately disables that feature for that request (for example, a headless subagent that disables `elicitation`, `io.modelcontextprotocol/ui`, or `io.modelcontextprotocol/tasks`, or an unauthenticated probe where the client disables extensions for that request). When a client omits a capability or extension, the server **MUST** treat it as unsupported for that request.
- Clients **MUST** send the same `clientCapabilities` across all pages of a paginated list request (`cursor`) and across all retries of a Multi Round-Trip Request (`inputResponses` / `requestState`).

#### Interaction with Response Caching

`docs/specification/draft/server/utilities/caching.mdx` defines cache keys as `(method, params)` and defines `cacheScope: "private"` as reusable within the same authorization context (for example, the same access token). That scope alone does not isolate differing `clientCapabilities` under one token (such as a host agent and a headless subagent sharing a token or stdio server).

- **Cache key:** Clients and MCP-aware caches **MUST** include `io.modelcontextprotocol/protocolVersion` and the canonicalized `io.modelcontextprotocol/clientCapabilities` object (both core capabilities and `extensions`) in the cache key alongside `(method, params)`. Clients **MUST NOT** serve a cached response for a request whose `protocolVersion` or `clientCapabilities` differs from the request that produced the cached entry.
- **Cache scope:** If a server varies a cacheable response based on `clientCapabilities` or per-peer extension policy, the server **MUST** set `cacheScope` to `"private"`. HTTP-level intermediaries that cannot inspect JSON-RPC request bodies cannot safely share capability-varied `"public"` responses across callers.

### 3. Per-Response Active `serverCapabilities`

This SEP adds an optional reserved key `"io.modelcontextprotocol/serverCapabilities"` (typed as `ServerCapabilities`) to `ResultMetaObject` so clients can verify which extensions were active for a specific response.

**Definition of active:** On a response, an extension is **active** if and only if it was **mutually negotiated** for that request—meaning the client advertised it in `_meta["io.modelcontextprotocol/clientCapabilities"].extensions`, the server enabled it for that request, and both sides agreed on a compatible effective `revision` (see §6).

- Whenever one or more extensions are active for a request, the server **MUST** include `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` containing every active extension mapped to the server's settings object for that extension (including `"revision"` when defined).
- Whenever no extensions are active for a request, the server **SHOULD** omit `io.modelcontextprotocol/serverCapabilities` (or omit `extensions`).
- If an extension that the client advertised on a request is absent from `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` (or `io.modelcontextprotocol/serverCapabilities` is absent), the client **MUST** treat that extension as **not active** for that response (for example, the server does not support it, disabled it, or rejected its `revision` and reverted to core behavior).
- **Relationship to `server/discover`:** Non-extension `ServerCapabilities` (`tools`, `resources`, `prompts`, `completions`) are not negotiated per request against `clientCapabilities`. Omitting those fields from `result._meta["io.modelcontextprotocol/serverCapabilities"]` does **not** indicate that the server lacks those primitives. `DiscoverResult.capabilities` from `server/discover` remains the complete declaration of all server capabilities. On a `server/discover` response, `DiscoverResult.capabilities` advertises all extensions enabled by the server, while `result._meta["io.modelcontextprotocol/serverCapabilities"]` (when present) reports only the extensions mutually negotiated for that call.

### 4. No Assumed Support, Validation Order, and Error Handling

Neither party may assume extension support without an explicit declaration from the other party.

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Client->>Server: server/discover (_meta.clientCapabilities.extensions)
    Server-->>Client: DiscoverResult (capabilities.extensions + _meta.serverCapabilities)

    alt Both advertise extension with compatible revision
        Client->>Server: tools/list (_meta.clientCapabilities.extensions)
        Server-->>Client: Adapted tools/list (+ _meta.serverCapabilities.extensions)
        Client->>Server: extension method (_meta.clientCapabilities.extensions)
        Server-->>Client: Extension result (+ _meta.serverCapabilities.extensions)
    else Server enabled extension; client omitted it or sent incompatible revision
        Client->>Server: extension method (_meta.clientCapabilities)
        Server-->>Client: Error -32021 (MissingRequiredClientCapabilityError)
    else Server does not implement or disabled extension
        Client->>Server: extension method (_meta.clientCapabilities)
        Server-->>Client: Error -32601 (Method not found)
    end
```

- **Server obligation:** A server **MUST NOT** assume a client supports an extension unless the client advertises it in `clientCapabilities.extensions` on the current request. This aligns with `basic/index.mdx`: "A server MUST NOT rely on capabilities the client has not declared."
- **Client obligation:** A client **MUST NOT** invoke extension-defined methods unless it has observed a compatible server declaration for that extension (including any required server setting, such as `directoryRead: true` for `resources/directory/read`). A client satisfies this requirement either by observing `DiscoverResult.capabilities.extensions` from a fresh `server/discover` response (within `ttlMs` and the same authorization context) or by observing `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` on an earlier response (for example, an inline `tools/call` returning an async task with `io.modelcontextprotocol/tasks` echoed in `_meta`).
- **Graceful degradation:** If one party supports an extension (or revision) and the other does not, the supporting party **MUST** revert to core protocol behavior or reject the request with an appropriate error.
- **Security invariant:** Implementations **MUST NOT** treat extension advertisement as an authorization or trust signal. Servers **MUST NOT** relax authentication or authorization checks because of advertised extensions, and **SHOULD** enforce authentication before returning extension capability errors.

#### Validation Order and Error Matrix

Servers **MUST** process `clientCapabilities.extensions` in the following order:

1. **Authentication and protocol version:** Enforce transport authentication (`HTTP 401`) and protocol version validation (`-32022`) before capability checks.
2. **Structural validation (`-32602`):** Verify that `extensions` (if present) is a JSON object, every entry value is a JSON object, and any `revision` property inside an entry is a `string`. Reject violations with JSON-RPC error code `-32602` (`Invalid params`) and HTTP `400 Bad Request` on Streamable HTTP.
3. **Unrecognized extension identifiers:** Servers **MUST** ignore unrecognized extension identifiers without failing the request.
4. **Effective revision matching (before role-field validation):** For each recognized, server-enabled extension, check effective `revision` compatibility (see §6) **before** validating revision-specific settings properties. This prevents a field-type change in a newer revision from triggering `-32602` instead of graceful fallback or `-32021`.
5. **Known in-role property validation (`-32602`):** For a recognized, compatible extension, reject a known client-settings property that has an invalid type with `-32602` (HTTP `400 Bad Request`). Receivers **MUST** ignore unrecognized properties and properties defined only for the opposite role (without applying them).
6. **Method dispatch and capability errors:**

| Situation                                                                                                                                                     | Required server response                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extension-defined method, extension is not implemented or is disabled on the server for this request                                                          | `-32601` (`Method not found`, HTTP `404` on Streamable HTTP)                                                                                                          |
| Extension-defined method, extension is enabled on the server, client omitted that extension or sent an incompatible effective `revision`                      | `-32021` (`MissingRequiredClientCapabilityError`, HTTP `400`), with `data.requiredCapabilities.extensions` naming the required extension and required client settings |
| Any request carrying an incompatible `revision` on an **unrelated** optional extension (for example, `skills/list` carrying an unsupported `events` revision) | Treat only the unrelated extension as unsupported; process the requested method normally                                                                              |
| Core method (`tools/list`, `tools/call`, etc.) with an omitted or incompatible optional extension                                                             | Treat the extension as unsupported and revert to core behavior; return `-32021` only if the specific operation cannot execute without that capability                 |
| `server/discover` with an incompatible extension `revision`                                                                                                   | **MUST NOT** fail with `-32021` solely for an extension mismatch; return `DiscoverResult` with the server's `capabilities.extensions`                                 |

**Client handling of malformed server `extensions`:** If a client receives a malformed entry in `ServerCapabilities.extensions` (a non-object value, a non-string `revision`, or an invalid type for a known server-settings property), the client **MUST** treat that extension as unsupported without failing core discovery. If `extensions` itself is not a JSON object, the client **MUST** treat all server extensions as unsupported.

### 5. Extension Settings Schemas

Every extension specification **MUST** define separate settings schemas for both roles (an editorial requirement enforced in `docs/extensions/overview.mdx` §Requirements):

- **Client settings schema:** The JSON object properties permitted under `ClientCapabilities.extensions[id]`.
- **Server settings schema:** The JSON object properties permitted under `ServerCapabilities.extensions[id]`.
- **No extension-specific settings:** When a role has no extension-specific settings, the extension specification **MUST** state that the role defines no extension-specific properties (`{}` on the wire, aside from the reserved `revision` property when used by Experimental or Beta extensions). If published as JSON Schema, an empty settings schema **MUST** constrain the object (for example, `{"type": "object", "additionalProperties": false}` or permitting only `"revision": {"type": "string"}`), not an unconstrained `{}`.
- **Role separation:** A client **MUST NOT** send properties defined only in the server settings schema. A server **MUST NOT** send properties defined only in the client settings schema.
- **Receiver tolerance:** Receivers **MUST** ignore unrecognized properties and opposite-role properties inside a recognized extension's settings object (other than the reserved `revision` property) without applying them. This preserves forward compatibility for additive fields and prevents dual-era `server/discover` probes from misclassifying modern servers as legacy on `-32602`.
- **Fallback documentation:** Every extension specification **MUST** document its expected fallback behavior when the other party does not advertise the extension or advertises an incompatible `revision`.

### 6. Extension Revision and Version Compatibility

`revision` is a reserved optional `string` property on `ExtensionSettings` (`ClientCapabilities.extensions[id]` and `ServerCapabilities.extensions[id]`).

- **Stable extensions:** Per [SEP-3392](./3392-extension-lifecycle.md), a Stable extension follows the behavior defined for the core protocol revision declared on the request. Both parties **MUST** still advertise the extension in `capabilities.extensions` using the role-specific settings schema for that protocol revision.
- **Experimental and Beta extensions (`revision`):**
  - When an Experimental or Beta extension introduces a breaking change under the same identifier, its specification **MUST** define or increment a distinct `revision` string in both its client and server settings schemas (amending SEP-3392's `SHOULD`).
  - An absent `revision` property denotes the extension's **initial revision**. Together, an explicit `revision` string or an absent `revision` forms the **effective revision**.
  - When an extension specification defines a `revision` value, every client and server implementing that revision **MUST** include `"revision"` with that exact string in its settings object.
  - A peer **MUST** enable an extension only when its own effective revision matches the peer's effective revision. If the peer's effective revision is unknown or does not match (including receiving a `revision` string when supporting only the initial revision, or receiving `{}` when requiring `"revision": "2"`), the peer **MUST** treat the extension as unsupported for that interaction:
    - A **client** receiving a non-matching effective `revision` in `server/discover` **MUST NOT** invoke that extension's methods.
    - A **server** receiving a non-matching effective `revision` on a core method **MUST** revert to core behavior for that extension (and omit it from `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions`).
    - A **server** receiving a non-matching effective `revision` on an enabled extension-defined method **MUST** reject the request with `MissingRequiredClientCapabilityError` (`-32021`). If the server requires a non-initial revision, `data.requiredCapabilities.extensions[id]` **MUST** include `"revision"` with the required string. If the server requires the initial revision, `data.requiredCapabilities.extensions[id]` omits `revision` (for example, `{}`), and a client that sent a `revision` string **MUST** interpret absent `revision` in `-32021` as requiring the initial revision.
- **Coexisting incompatible versions:** A single `revision` string is a mismatch circuit-breaker for single-revision Beta cutovers. Per [SEP-3392](./3392-extension-lifecycle.md), when two incompatible behaviors must coexist simultaneously under one core protocol revision, the extension **MUST** define a new extension identifier (for example, `com.example/my-extension-v2`).

### 7. Wire Examples

_(Examples use `"2026-07-28"` as the current `LATEST_PROTOCOL_VERSION` placeholder in `schema/draft/schema.ts`. The release workflow stamps the adopting revision date at release time.)_

#### Modern: Client core request (`tools/list`) with extension capabilities

A client supporting `io.modelcontextprotocol/skills` (no client settings: `{}`) and `io.modelcontextprotocol/ui` includes both on `tools/list`, even though `tools/list` is a core method:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": {
        "name": "ExampleClient",
        "version": "1.0.0"
      },
      "io.modelcontextprotocol/clientCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/skills": {},
          "io.modelcontextprotocol/ui": {
            "mimeTypes": ["text/html;profile=mcp-app"]
          }
        }
      }
    }
  }
}
```

#### Modern: Server `tools/list` response with active `serverCapabilities`

The server supports `io.modelcontextprotocol/skills` (and hid fallback skill tools) but does not support `io.modelcontextprotocol/ui`. It echoes only the mutually negotiated extension in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` and sets `cacheScope` to `"private"` because the tool list varied by `clientCapabilities`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "resultType": "complete",
    "tools": [
      {
        "name": "run_tests",
        "description": "Run the project test suite",
        "inputSchema": {
          "type": "object",
          "properties": {}
        }
      }
    ],
    "_meta": {
      "io.modelcontextprotocol/serverInfo": {
        "name": "ExampleServer",
        "version": "1.0.0"
      },
      "io.modelcontextprotocol/serverCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/skills": {
            "directoryRead": true
          }
        }
      }
    },
    "ttlMs": 300000,
    "cacheScope": "private"
  }
}
```

#### Modern: Server `server/discover` response

`DiscoverResult.capabilities` declares all server capabilities and extensions (`directoryRead` appears only in server capabilities). Because `io.modelcontextprotocol/skills` was also mutually negotiated on this request, the server echoes it in `_meta["io.modelcontextprotocol/serverCapabilities"]` (assuming capabilities do not vary by caller here, `"public"` is used, while servers varying `DiscoverResult` by caller set `"private"`):

```json
{
  "jsonrpc": "2.0",
  "id": "discover-1",
  "result": {
    "resultType": "complete",
    "supportedVersions": ["2026-07-28"],
    "capabilities": {
      "tools": {},
      "resources": {},
      "extensions": {
        "io.modelcontextprotocol/skills": {
          "directoryRead": true
        },
        "io.modelcontextprotocol/tasks": {}
      }
    },
    "_meta": {
      "io.modelcontextprotocol/serverInfo": {
        "name": "ExampleServer",
        "version": "1.0.0"
      },
      "io.modelcontextprotocol/serverCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/skills": {
            "directoryRead": true
          }
        }
      }
    },
    "ttlMs": 3600000,
    "cacheScope": "public"
  }
}
```

#### Modern: Error for a Beta extension `revision` mismatch (`-32021`)

Suppose a Beta extension `com.example/workflow` uses `"revision": "2"`. A client sends a `com.example/workflow` extension method declaring the initial revision (`{}`) or omitting the extension. The server rejects the request with `MissingRequiredClientCapabilityError`:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "error": {
    "code": -32021,
    "message": "Missing required client capability",
    "data": {
      "requiredCapabilities": {
        "extensions": {
          "com.example/workflow": {
            "revision": "2"
          }
        }
      }
    }
  }
}
```

#### Legacy (`2025-11-25`, non-normative dual-era guidance): `initialize` handshake

Dual-era implementations carrying `capabilities.extensions` over `initialize` **SHOULD** apply the same bilateral advertisement and role-separated settings:

**Client `initialize` request:**

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-11-25",
    "capabilities": {
      "elicitation": {},
      "extensions": {
        "io.modelcontextprotocol/skills": {}
      }
    },
    "clientInfo": {
      "name": "ExampleClient",
      "version": "1.0.0"
    }
  }
}
```

**Server `initialize` response:**

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-11-25",
    "capabilities": {
      "resources": {},
      "extensions": {
        "io.modelcontextprotocol/skills": {
          "directoryRead": true
        }
      }
    },
    "serverInfo": {
      "name": "ExampleServer",
      "version": "1.0.0"
    }
  }
}
```

### 8. Proposed Specification Text Changes

When accepted, this SEP updates the following files in `docs/specification/draft/`, `schema/draft/`, and `docs/extensions/`:

#### A. `docs/specification/draft/basic/versioning.mdx`

1. In `## Protocol Version Negotiation`, qualify the `server/discover` optionality sentence:

   > Servers **MUST** implement [`server/discover`](/specification/draft/server/discover). Clients **MAY** call it before sending core requests to learn the server's supported versions and capabilities up front, or invoke core RPCs inline and handle `UnsupportedProtocolVersionError`. Before invoking extension-defined methods, clients **MUST** observe a compatible server declaration for that extension (see [Extension Negotiation](#extension-negotiation)).

2. Replace `## Extension Negotiation` with:

````markdown
## Extension Negotiation

Clients and servers negotiate support for optional
[extensions](/extensions/overview) beyond the core protocol through
capability declarations.

Any client or server that enables an extension for MCP JSON-RPC interactions
**MUST** advertise it in the `extensions` field of its capabilities:

- Clients **MUST** advertise enabled extensions in
  `_meta["io.modelcontextprotocol/clientCapabilities"].extensions` on every
  request where the client permits that extension, regardless of whether that
  request is specific to the extension or not. This includes core methods
  (`server/discover`, `tools/list`, `resources/list`, `prompts/list`,
  `tools/call`, `resources/read`, `subscriptions/listen`,
  `completion/complete`) as well as extension-defined methods. A client
  **MAY** omit an extension on a specific request only to disable that
  extension for that request.
- Servers **MUST** advertise enabled extensions in `capabilities.extensions`
  of the `server/discover` result.
- Whenever one or more extensions are active (mutually negotiated with a
  compatible effective `revision`) for a request, the server **MUST** echo
  every active extension and its server settings object in
  `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions`.
  If an extension advertised by the client is absent from response `_meta`,
  the client **MUST** treat that extension as not active for that response.

Implementations **MUST** place extensions under `capabilities.extensions` and
**MUST NOT** place them directly under `capabilities` or under
`capabilities.experimental`. An implementation **MUST NOT** advertise an
extension that is disabled by configuration or policy for the target peer or
request. Once an extension is promoted into the core specification in protocol
revision `R`, requests declaring `R` or later use core behavior
unconditionally without requiring extension advertisement.

Pre-connection HTTP or OAuth extensions whose server signal is carried in
HTTP or OAuth discovery metadata (`WWW-Authenticate`, RFC 9728 / RFC 8414,
`.well-known`) **MAY** complete their pre-connection bootstrap prior to
`server/discover` per their extension specifications. Pure out-of-band HTTP
consumers that never issue MCP JSON-RPC requests have no JSON-RPC capability
requirement.

The `extensions` field maps extension identifiers to `ExtensionSettings` JSON
objects. Extension identifiers **MUST** follow the
[`_meta` key naming rules](/specification/draft/basic/index#_meta), with a
mandatory prefix.

The following example shows a client advertising the
[Skills extension](/extensions/skills/overview) (`io.modelcontextprotocol/skills`)
and the [MCP Apps extension](/extensions/apps/overview)
(`io.modelcontextprotocol/ui`) on a request:

```json
{
  "_meta": {
    "io.modelcontextprotocol/clientCapabilities": {
      "extensions": {
        "io.modelcontextprotocol/skills": {},
        "io.modelcontextprotocol/ui": {
          "mimeTypes": ["text/html;profile=mcp-app"]
        }
      }
    }
  }
}
```

The following example shows a server advertising the
[Skills extension](/extensions/skills/overview) and the
[Tasks extension](/extensions/tasks/overview) in its `server/discover` result:

```json
{
  "capabilities": {
    "tools": {},
    "resources": {},
    "extensions": {
      "io.modelcontextprotocol/skills": {
        "directoryRead": true
      },
      "io.modelcontextprotocol/tasks": {}
    }
  }
}
```

### Extension Settings Schemas

Every extension specification **MUST** define both a client settings schema
(for `ClientCapabilities.extensions`) and a server settings schema (for
`ServerCapabilities.extensions`). When a role has no extension-specific
settings, the extension specification **MUST** state that the role defines no
extension-specific properties (`{}` on the wire, aside from any reserved
`revision` property).

Peers **MUST NOT** send properties defined only for the opposite role.
Receivers **MUST** ignore unrecognized extension identifiers. Inside a
recognized extension's settings object, receivers **MUST** ignore unrecognized
properties and opposite-role properties (other than `revision`) without
applying them.

### Revision Compatibility, Validation, and Fallback

A peer **MUST NOT** assume an extension is supported unless the other party
advertises it with a matching effective revision. Clients **MUST NOT** invoke
extension-defined methods unless they have observed a compatible server
declaration for that extension in a fresh `server/discover` response or in
`result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` from a
prior response.

- For **Stable** extensions, the core protocol revision declared on the
  request determines extension behavior.
- For **Experimental** and **Beta** extensions that introduce breaking
  changes under the same identifier, the extension **MUST** define or
  increment a distinct `revision` string in its client and server settings
  schemas. An absent `revision` represents the initial revision. Every peer
  implementing a revision with a defined `revision` string **MUST** include
  it in its settings object. When incompatible behaviors must coexist under
  one core protocol revision, the extension **MUST** define a new extension
  identifier.
- If a peer's effective `revision` does not match (including receiving a
  `revision` string when supporting only the initial revision, or receiving
  no `revision` when requiring a newer revision), the receiver **MUST** treat
  the extension as unsupported for that interaction.

Servers **MUST** validate `clientCapabilities.extensions` after authentication
and protocol version checks:

1. If `extensions` is not a JSON object, any entry value is not a JSON object,
   or any `revision` property is not a string, the server **MUST** return
   `-32602` (`Invalid params`, HTTP `400 Bad Request`).
2. Servers **MUST** check effective `revision` compatibility for recognized,
   enabled extensions before validating revision-specific properties. For a
   compatible revision, a known client-settings property with an invalid type
   **MUST** return `-32602` (HTTP `400 Bad Request`).
3. If an extension-defined method is called for an extension that is not
   implemented or is disabled on the server for that request, the server
   **MUST** return `-32601` (`Method not found`, HTTP `404`).
4. If an extension-defined method is called for a server-enabled extension
   that the client omitted or declared with a non-matching effective
   `revision`, the server **MUST** return
   [`MissingRequiredClientCapabilityError`](/specification/draft/schema#missingrequiredclientcapabilityerror)
   (`-32021`, HTTP `400`) whose `data.requiredCapabilities.extensions` names
   the required extension and client settings (omitting `revision` when the
   initial revision is required; a client that sent a `revision` string
   **MUST** interpret absent `revision` in `-32021` as requiring the initial
   revision).
5. A non-matching `revision` on an unrelated optional extension **MUST NOT**
   fail the requested method. On core methods, the server **MUST** revert to
   core behavior for unsupported extensions unless the specific operation
   cannot execute without that capability. `server/discover` **MUST NOT** fail
   with `-32021` solely because of an extension `revision` mismatch.

If a client receives a malformed entry in `ServerCapabilities.extensions`, it
**MUST** treat that extension as unsupported without failing core discovery.
If `extensions` is not a JSON object, the client **MUST** treat all server
extensions as unsupported.

Implementations **MUST NOT** treat extension advertisement as an authorization
or trust signal, and servers **MUST NOT** relax authentication or
authorization checks because of advertised extensions. Extension
specifications **MUST** document their expected fallback behavior.
````

#### B. `docs/specification/draft/basic/index.mdx`

1. Update **both** the `Reserved keys` table (line 355) and the `Per-request protocol fields` table (line 378) so `io.modelcontextprotocol/clientCapabilities` reads `"Client capabilities active for this request"`.
2. Add `io.modelcontextprotocol/serverCapabilities` to both the `Reserved keys` table and the `Per-response protocol fields` table (`Type: ServerCapabilities`, `Required: No`, `Description: Active server capabilities (mutually negotiated extensions) for this response`).
3. Immediately after the `MissingRequiredClientCapabilityError` paragraph, add:

```markdown
In `io.modelcontextprotocol/clientCapabilities`, clients **MUST** include every
enabled capability (both core capabilities and `extensions`) that they permit
the server to use for the request, regardless of whether that request is
specific to that capability or extension or not. A client **MAY** omit a
capability on a specific request only to disable it for that request. Clients
**MUST** keep `io.modelcontextprotocol/clientCapabilities` consistent across
pages of a paginated list request and retries of a multi round-trip request.
See [Extension Negotiation](/specification/draft/basic/versioning#extension-negotiation)
for extension rules.
```

4. Under `Per-response protocol fields`, add:

```markdown
Whenever one or more extensions are mutually negotiated (active) for a
request, servers **MUST** include `io.modelcontextprotocol/serverCapabilities`
in the result's `_meta` with those extensions under `extensions`. Omitting
non-extension `ServerCapabilities` fields (`tools`, `resources`, `prompts`,
`completions`) from response `_meta` does not indicate that the server lacks
those primitives; `server/discover` remains the complete declaration of server
capabilities.
```

#### C. `docs/specification/draft/server/utilities/caching.mdx`

1. Under `## Cache Key`, update the cache key rule to include `io.modelcontextprotocol/protocolVersion` and the canonicalized `io.modelcontextprotocol/clientCapabilities` object alongside `(method, params)`. Clients and MCP-aware caches **MUST NOT** serve a cached response when `protocolVersion` or `clientCapabilities` differs.
2. Under `### Cache Scope Field` / `#### Choosing a Cache Scope`, add that if a server varies a cacheable response based on `clientCapabilities` or per-peer extension policy, it **MUST** set `cacheScope` to `"private"`.

#### D. `docs/specification/draft/server/discover.mdx`

Under `## When to Call`, add **Extension negotiation** as a third scenario: clients **MUST** call `server/discover` before invoking extension-defined methods unless they have already observed a compatible server declaration in a fresh cached `DiscoverResult` (same authorization context, within `ttlMs`) or in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions`.

#### E. `docs/extensions/overview.mdx` and In-Repo Extension Guides

1. In `docs/extensions/overview.mdx`:
   - Under `### Requirements`: add that extension specifications **MUST** define both a client settings schema and a server settings schema (explicitly stating when a role defines no extension-specific properties) and **MUST** document expected fallback behavior.
   - Under `### Evolution`: update the `revision` paragraph to normative language matching `versioning.mdx` (`MUST` define or increment `revision` on breaking same-ID Experimental/Beta changes, and `MUST` treat non-matching effective `revision` as unsupported).
   - Under `## Negotiation`: state mandatory bilateral advertisement for modern revisions, per-response `_meta["io.modelcontextprotocol/serverCapabilities"]`, separate role schemas, and strict role separation. Keep the `### Initialization-Based Versions` note (`2025-11-25` non-normative for core conformance) and add that dual-era implementations carrying `capabilities.extensions` over `initialize` **SHOULD** follow the same bilateral rules.
2. Update conflicting summaries in `docs/extensions/skills/overview.mdx`, `docs/extensions/events/overview.mdx`, and `docs/extensions/auth/oauth-client-credentials.mdx` for the adopting revision so they reflect bilateral advertisement and separate client/server settings schemas.

#### F. `schema/draft/schema.ts`, Generated Schema Artifacts, and Changelog

1. Add `ExtensionSettings` to `schema/draft/schema.ts`:

```typescript
/**
 * Per-extension settings object carried in `ClientCapabilities.extensions`
 * or `ServerCapabilities.extensions`.
 *
 * @category `server/discover`
 */
export interface ExtensionSettings {
  /**
   * Optional revision identifier used by Experimental and Beta extensions to
   * detect breaking changes. An absent `revision` denotes the initial revision.
   */
  revision?: string;
  [key: string]: JSONValue;
}
```

2. Update `ClientCapabilities.extensions` and `ServerCapabilities.extensions` from `{ [key: string]: JSONObject }` to `{ [key: string]: ExtensionSettings }`, updating their JSDoc with mandatory bilateral advertisement and role-separation rules.
3. Add `"io.modelcontextprotocol/serverCapabilities"?: ServerCapabilities;` to `ResultMetaObject`.
4. Update JSDoc on `RequestMetaObject["io.modelcontextprotocol/clientCapabilities"]` (every active capability on every request) and `MissingRequiredClientCapabilityError` (also returned when a required extension is declared with an incompatible effective `revision`).
5. Run `npm run generate:schema` to regenerate `schema/draft/schema.json` and `docs/specification/draft/schema.mdx`, and add a changelog entry to `docs/specification/draft/changelog.mdx`.

## Rationale

The design choices in this SEP align extension negotiation with stateless MCP ([SEP-2575](./2575-stateless-mcp.md)) and the extension lifecycle ([SEP-3392](./3392-extension-lifecycle.md)):

- **Predictable capability state:** Requiring bilateral advertisement gives both sides a deterministic contract. An extension is active on a request if and only if both peers enabled it and advertised matching effective revisions.
- **Observable response confirmation:** Echoing active extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` lets clients detect silent fallback, handle rolling deploys across heterogeneous server nodes, and discover server extension support in-band without forcing full `ServerCapabilities` on every response.
- **Uniform `clientCapabilities` semantics:** Applying the always-send rule to all `io.modelcontextprotocol/clientCapabilities` matches `elicitation.mdx` and [SEP-2575](./2575-stateless-mcp.md), removes the "relevant to this request" ambiguity in `basic/index.mdx`, and avoids special-casing `extensions` in SDKs.
- **Clear schema contracts:** Separate client and server settings schemas eliminate the ambiguity that led clients to send server-only properties such as `directoryRead: true`.
- **Safe evolution without new error codes:** Reusing `MissingRequiredClientCapabilityError` (`-32021`) lets servers report exact missing extension or `revision` requirements using `ClientCapabilities`, while `ExtensionSettings.revision?: string` lets standard JSON Schema validators catch non-string revisions as `-32602`.

### Alternatives Considered

#### 1. `SHOULD` instead of `MUST` for extension advertisement

We considered recommending (`SHOULD`) bilateral advertisement instead of requiring (`MUST`) it.

**Why rejected:** With `SHOULD`, servers cannot distinguish a client that lacks an extension from a compliant client that omitted it. Servers therefore could not safely hide fallback tools, tailor `tools/list` responses, or enforce Beta `revision` compatibility.

#### 2. Allowing extensions to opt out of one-sided advertisement

We considered allowing client-initiated extensions (such as `io.modelcontextprotocol/skills`) to specify server-only advertisement.

**Why rejected:** Even client-initiated extensions benefit from server-side adaptation on core methods (such as omitting fallback skill tools). Any Experimental or Beta extension may later add a breaking `revision` or client setting. Omitting client advertisement initially makes adding it later a breaking change for deployed clients. A universal `MUST` for MCP JSON-RPC extensions keeps SDKs uniform and costs only an empty `{}` entry.

#### 3. Method-scoped client capabilities in modern versions

We considered sending a capability or extension only on methods directly defined by that feature.

**Why rejected:** In stateless MCP, a client cannot predict which core methods a server adapts for a capability. For example, `skills` can affect `tools/list` and `server/discover`, `ui` affects `tools/list` and `tools/call`, `tasks` affects `tools/call` and `subscriptions/listen`, and `elicitation` can affect `tools/list` and `tools/call`. `elicitation.mdx` already requires declaration on each request. Sending active capabilities on every request adds negligible payload while preserving explicit per-request disabling.

#### 4. Returning full `ServerCapabilities` on every response vs. active-only `_meta["io.modelcontextprotocol/serverCapabilities"]` vs. relying solely on `server/discover`

- **Relying solely on `server/discover`** leaves clients blind to silent fallback (such as a `revision` mismatch on `tools/call`), heterogeneous backend fleets during rolling deploys, and inline `tasks/call` flows that skipped `server/discover`.
- **Returning full `ServerCapabilities` on every response** repeats every server primitive and extension setting on every `tools/call` and `resources/read`, duplicating `DiscoverResult.capabilities` and conflicting with SEP-2575's pay-as-you-go principle.
- **Active-only `result._meta["io.modelcontextprotocol/serverCapabilities"]` (chosen)** adds zero overhead when no extension is negotiated, is computed deterministically by SDK middleware as the client-server intersection, and confirms exactly which extensions and revisions were active for each response.

#### 5. Defining a dedicated error code for extension revision mismatch

We considered allocating a new reserved error code in `-32020..-32099` for unsupported extension revisions.

**Why rejected:** `MissingRequiredClientCapabilityError` (`-32021`) already carries `data.requiredCapabilities: ClientCapabilities` (which includes `extensions`), and updating its JSDoc covers revision mismatches without adding another error code to every SDK.

#### 6. Optimistic client invocation of extension methods without prior server declaration

We considered allowing clients to call extension methods optimistically and treat `-32601` as "unsupported."

**Why rejected:** Extension methods can depend on server settings (such as `directoryRead: true` for `resources/directory/read`) or Beta `revision` matching before invocation. Allowing either a fresh cached `server/discover` result or an in-band `_meta["io.modelcontextprotocol/serverCapabilities"]` declaration avoids unnecessary extra round-trips while keeping extension invocation safe.

## Backward Compatibility

### Schema and Wire Impact

- **Additive schema changes:** `ResultMetaObject["io.modelcontextprotocol/serverCapabilities"]` is optional and ignored by older clients. `ExtensionSettings` narrows only the reserved `revision` property to `string` while preserving `[key: string]: JSONValue` for all other properties.
- **Tightened behavioral requirements:** In the adopting protocol revision and later, clients and servers become non-compliant if they enable an MCP JSON-RPC extension without advertising it, send opposite-role settings properties, place extensions under `capabilities` or `capabilities.experimental`, or fail to echo active extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"]`.

### Transition Path

1. **Protocol version boundary:** Published `2026-07-28` and `2025-11-25` snapshots are immutable. New conformance failures (`MUST` / `-32021`) apply only to requests declaring the adopting protocol revision (cut from `draft`) and later. Servers serving `2026-07-28` requests remain free to accept legacy callers (such as `skills/list` without client advertisement) while logging warnings, and enforce `-32021` strictly on the adopting revision.
2. **Extension specification updates:** Official extension repositories (`ext-skills`, `ext-events`, `ext-auth`, `ext-tasks`, `ext-apps`) update their `draft/` or Beta specifications for the next protocol revision to document separate client and server settings schemas and fallback behavior without altering published `2026-07-28` Stable snapshots (per [SEP-3392](./3392-extension-lifecycle.md)).
3. **Tolerant settings parsing:** Because receivers **MUST** ignore unrecognized and opposite-role properties inside known extension settings objects, servers will not break existing clients sending `{"directoryRead": true}` while those clients migrate to `{}`, and dual-era `server/discover` probes will not trigger erroneous legacy fallback via `-32602`.

## Security Implications

- **Client fingerprinting:** Advertising active capabilities and extensions on every request increases a client's passive fingerprint surface. Extensions remain disabled by default and require explicit opt-in. Clients **SHOULD** enable only extensions configured for the target server and **MAY** disable capabilities on a specific request (for example, an unauthenticated probe) by omitting them and refraining from using them on that request.
- **Capability spoofing and untrusted settings:** Extension capabilities and settings are self-reported and unverified. As stated normatively in §4, implementations **MUST NOT** treat extension advertisement as an authorization or trust signal, and servers **MUST NOT** relax authentication or authorization checks because of advertised extensions. Implementations should validate known settings against their schemas and bound `_meta` and `capabilities` payload sizes.
- **Cache poisoning and cross-caller leakage:** Varying cacheable responses (`tools/list`, `resources/list`, `server/discover`) by `clientCapabilities` risks serving capability-mismatched output across callers or across subagents sharing one access token. This SEP addresses both vectors by adding `protocolVersion` and canonicalized `clientCapabilities` to the MCP cache key (`caching.mdx`) and requiring `cacheScope: "private"` whenever a response varies by `clientCapabilities` or per-peer policy.
- **Error-based capability disclosure:** Returning `-32021` for a disabled extension would disclose internal server features. §4 requires servers to return `-32601` (`Method not found`, HTTP `404`) for disabled or unimplemented extensions and to enforce authentication before capability checks.

## Reference Implementation

We will link a working prototype before acceptance (per [Prototype Requirements](https://modelcontextprotocol.io/community/sep-guidelines#prototype-requirements)) and complete reference implementation plus conformance tests before Final (per [SEP-2484](./2484-conformance-tests-required-for-final-seps.md)):

- **SDK prototype:** TBD (client/server capability negotiation and response `_meta["io.modelcontextprotocol/serverCapabilities"]` in an official MCP SDK branch).
- **Conformance scenario:** TBD (`modelcontextprotocol/conformance` scenario targeting `draft` and `sep-NNNN.yaml` traceability file).

## Testing Plan

Conformance scenarios targeting the `draft` specification will verify observable wire requirements (editorial obligations on extension specification authors in §5 and `docs/extensions/overview.mdx` will be recorded as editorial exclusions in `sep-NNNN.yaml` per [SEP-2484](./2484-conformance-tests-required-for-final-seps.md)):

1. **Consistent client advertisement across methods:** For a given client configuration, the client sends the same enabled core capabilities and `extensions` in `_meta["io.modelcontextprotocol/clientCapabilities"]` across `server/discover`, `tools/list`, `tools/call`, and extension-defined requests.
2. **Server advertisement on discovery:** A server with an enabled extension includes it in `server/discover` `result.capabilities.extensions`.
3. **Per-response active `serverCapabilities`:** When an extension is mutually negotiated with a compatible revision, the server echoes it in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions`. When omitted or incompatible, the server omits it from response `_meta`.
4. **Canonical placement:** Conformance checks fail if an extension appears directly under `capabilities` or `capabilities.experimental`.
5. **Error matrix (`-32601` vs `-32021` vs `-32602`):**
   - Disabled or unimplemented extension method returns `-32601` (HTTP `404`).
   - Enabled extension method with omitted client extension or non-matching effective `revision` returns `-32021` (HTTP `400`) with `data.requiredCapabilities.extensions` (including absent `revision` when initial revision is required).
   - Non-object `extensions`, non-object entry value, non-string `revision`, or mistyped known in-role property returns `-32602` (HTTP `400`).
   - `server/discover` with a non-matching extension `revision` succeeds with `DiscoverResult` rather than `-32021`.
6. **Two-extension isolation:** Calling an enabled extension method (`skills/list`) while advertising an incompatible `revision` on an unrelated extension succeeds and echoes only the compatible extension in response `_meta`.
7. **Unrecognized identifiers and opposite-role properties:** Both peers ignore unrecognized extension identifiers and opposite-role properties (such as client `directoryRead: true`) without failing the request or applying those properties.
8. **Role-separated senders:** Conformance checks verify that clients do not emit server-only settings properties and servers do not emit client-only settings properties.
9. **Malformed server `extensions` resilience:** A client receiving a malformed entry in `ServerCapabilities.extensions` treats that extension as unsupported without failing core discovery.
10. **Cache key and scope isolation:** A server varying `tools/list` by `clientCapabilities` returns `cacheScope: "private"`, and a client does not reuse a cached response under the same authorization token when `clientCapabilities` changes.

## Open Questions

1. **Multi-revision Beta coexistence without a new identifier:** Single-string `revision` works cleanly as a mismatch circuit-breaker (and `server/discover` never fails on mismatch), while simultaneous dual-revision support uses a new identifier (`-v2`) per [SEP-3392](./3392-extension-lifecycle.md). Do any Beta working groups need a server-side list of supported revisions (for example, `supportedRevisions: string[]`) to avoid flag-day cutovers under a single identifier?
2. **Non-extension `ServerCapabilities` in response `_meta`:** Should servers be permitted (`MAY`) to include non-extension `ServerCapabilities` (`tools`, `resources`, `prompts`, `completions`) in `result._meta["io.modelcontextprotocol/serverCapabilities"]`, or should response `_meta` restrict `serverCapabilities` strictly to negotiated `extensions` to eliminate any chance of clients misinterpreting omitted primitive fields?
