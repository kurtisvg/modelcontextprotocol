# SEP-0000: Clarifying Client Capabilities and Extension Advertisement

- **Type**: Standards Track
- **Created**: 2026-12-18
- **Author(s)**: Kurtis Van Gent (@kurtisvg), Gabriel Zimmerman (@gjz22)
- **Sponsor**: None
- **PR**: https://github.com/modelcontextprotocol/modelcontextprotocol/pull/{NUMBER}
- **Related**: [SEP-2127](./2127-mcp-server-cards.md), [SEP-2133](./2133-extensions.md), [SEP-2484](./2484-conformance-tests-required-for-final-seps.md), [SEP-2575](./2575-stateless-mcp.md), [SEP-2640](./2640-skills-extension.md), [SEP-2663](./2663-tasks-extension.md), [SEP-3392](./3392-extension-lifecycle.md), [SEP-3415](./3415-events-extension.md)

## Abstract

This SEP makes extension capability advertisement mandatory and bidirectional for future revisions of the Model Context Protocol (`docs/specification/draft/`). Today, the core specification says peers can negotiate optional extensions without requiring them to advertise every extension they enable. It also refers to a single settings object per extension, leaves per-request scoping of `clientCapabilities` unclear, omits response-level confirmation of active extensions, and leaves Experimental and Beta `revision` mismatch handling non-normative.

This proposal amends [SEP-2133](./2133-extensions.md) and [SEP-3392](./3392-extension-lifecycle.md) with five rules for the adopting protocol revision and later:

1. Any client or server that enables an extension for MCP JSON-RPC interactions **MUST** advertise it in `capabilities.extensions`.
2. Clients **MUST** include every capability enabled for the target server in `_meta["io.modelcontextprotocol/clientCapabilities"]` (both core capabilities and `extensions`) on every request, regardless of whether that request is specific to that capability or extension or not.
3. Servers **MUST** echo active extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` whenever at least one extension is active for a response.
4. Extension specifications **MUST** define separate client and server settings schemas, and senders **MUST NOT** include opposite-role properties.
5. Peers **MUST NOT** assume extension support unless the other party advertises a matching effective `revision`.

Client capabilities and extensions represent the complete set of capabilities the client has enabled for the target server at the time a request is made. They are properties of the client, not of the individual request. This allows servers to tailor their responses based on the client's current capabilities, for example, by adapting a `tools/list` response. This SEP makes that intent explicit and unambiguous.

## Motivation

The current specification leaves five gaps in extension negotiation:

1. **No normative advertisement requirement:** `versioning.mdx#extension-negotiation` says peers "can negotiate support for optional extensions" without requiring advertisement. Extension specs have diverged: `tasks` expects bilateral advertisement, `events` says clients "may declare" it, and `skills` specifies only server advertisement.
2. **Ambiguous settings ownership:** `versioning.mdx` and `docs/extensions/overview.mdx` refer to a single "settings object" per extension, leaving implementers to guess when one role has settings and the other does not.
3. **Unclear per-request capability scoping:** `basic/index.mdx` describes `io.modelcontextprotocol/clientCapabilities` as "Client capabilities relevant to this request." Implementers cannot tell whether to include capabilities only on methods tied to them (such as `skills/list`) or on all requests (such as `tools/list`, `resources/list`, and `server/discover`). If omitted on `tools/list`, servers cannot hide fallback tools, attach UI metadata, or filter tools that require elicitation.
4. **No response-level signal of active extensions:** Because `server/discover` is optional for core calls and load-balanced fleets roll out updates unevenly, a client sending an extension on `tools/list` or `tools/call` cannot tell whether the server applied it or silently reverted to core behavior.
5. **Non-normative revision handling:** [SEP-3392](./3392-extension-lifecycle.md) recommends a `revision` string for Experimental and Beta breaking changes (`SHOULD` / `SHOULD NOT`), but servers cannot detect client revision mismatches unless clients advertise the extension.

### Evidence from the Skills extension

The Skills extension (`io.modelcontextprotocol/skills`, [SEP-2640](./2640-skills-extension.md)) defines only server advertisement (`capabilities.extensions["io.modelcontextprotocol/skills"]`, with optional `directoryRead: true`) and shows `"io.modelcontextprotocol/clientCapabilities": {}` in `modelcontextprotocol/ext-skills` (`specification/beta/skills.mdx`).

In the `evalstate/mcp-clients` dataset (through 2026-12-09, 45,922 raw records), clients advertise `io.modelcontextprotocol/skills` anyway, inconsistently:

| Observed client configuration                                                | Count |
| ---------------------------------------------------------------------------- | ----- |
| Distinct normalized client names advertising `skills` in `extensions`        | 80    |
| Client names observed sending `{}` as the settings object                    | 76    |
| Client names observed sending server-only `{"directoryRead": true}`          | 5     |
| Client names observed placing the key under `capabilities` or `experimental` | 2     |

The 80 clients include Claude.ai, GitHub Copilot, VS Code Agent Host, OpenCode, Kiro, and Glean (the `76` and `5` rows count configurations across versions/builds of those 80 client names). Without mandatory bilateral advertisement and role-separated schemas, servers cannot rely on client declarations to adapt responses or evolve Beta revisions safely.

The [TypeScript](https://github.com/modelcontextprotocol/typescript-sdk/blob/fae78de4b96fac9a5999e8dbbaf089750e60461f/packages/client/src/ext/skills/skillsClient.ts#L151-L192), [.NET](https://github.com/modelcontextprotocol/csharp-sdk/blob/09dafc9c8723554f30367daea8fb036b050dfcda/src/ModelContextProtocol.Extensions.Skills/Client/McpSkillsClientExtensions.cs#L100-L119), [Go](https://github.com/modelcontextprotocol/go-sdk/blob/508fb6849e4cfed93770e5eb8c061625c98d8bcf/extensions/skills/client.go#L16-L55), [Rust](https://github.com/modelcontextprotocol/rust-sdk/blob/f774ca2dc7751f14f4add88c7c1d02b87f15c491/crates/rmcp/src/service/client.rs#L1761-L1789), and [Swift](https://github.com/modelcontextprotocol/swift-sdk/blob/441ccb200078ac551529fd76fc3b53b3a05bd337/Sources/MCP/Client/ClientSkills.swift#L314-L344) Skills helpers check server support without adding a client declaration. Applications such as [OpenCode](https://github.com/anomalyco/opencode/blob/d1772ec100dbf4e35c20597675da9bba5d899ab2/packages/core/src/mcp/client.ts#L445-L461) can add it themselves. In the [Python SDK](https://github.com/modelcontextprotocol/python-sdk/blob/c1ba87894b7c6a2921d349e674ec4ffbb7f6abae/src/mcp/client/extensions/skills.py#L45-L60) and [FastMCP](https://github.com/PrefectHQ/fastmcp/blob/ca9990bb8b8243720b899e5a249ca2c1a0474b26/fastmcp_slim/fastmcp/client/mixins/skills.py#L59-L71), registering the Skills extension adds the declaration.

### Evidence from the MCP Apps extension

Both the [published MCP Apps specification (2026-01-26)](https://github.com/modelcontextprotocol/ext-apps/blob/28501ce9f6db6f3adf170915ebdbb2dac6915da3/specification/2026-01-26/apps.mdx#L1529-L1560) and the [draft](https://github.com/modelcontextprotocol/ext-apps/blob/28501ce9f6db6f3adf170915ebdbb2dac6915da3/specification/draft/apps.mdx#L2528-L2559) say servers **SHOULD** check client capabilities before registering UI-enabled tools and **MAY** register different tool variants. Both illustrate `get_weather` with an interactive dashboard or a text-only fallback. In stateless MCP, the server needs the client's `io.modelcontextprotocol/ui` declaration on `tools/list`, not just `tools/call`, to decide which variant to advertise.

### Evidence from capability declaration in client libraries

All ten official SDKs reviewed support client-level defaults. They differ in how they determine `clientCapabilities` for each stateless request:

| Client SDKs                                                                                    | How the SDK determines `clientCapabilities`                                              |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Python][cap-python], [Ruby][cap-ruby], [PHP][cap-php]                                         | Client settings take precedence over request `_meta`.                                    |
| [TypeScript][cap-ts], [Rust][cap-rust], [Go][cap-go], [Kotlin][cap-kotlin], [Swift][cap-swift] | Request `_meta` can replace the client's default declaration.                            |
| [.NET][cap-dotnet]                                                                             | Merges session and request declarations. Session values win for matching top-level keys. |
| [Java][cap-java]                                                                               | Derives capabilities from client handlers, which callers can change per call.            |

[cap-python]: https://github.com/modelcontextprotocol/python-sdk/blob/c1ba87894b7c6a2921d349e674ec4ffbb7f6abae/src/mcp/client/session.py#L159-L171
[cap-ruby]: https://github.com/modelcontextprotocol/ruby-sdk/blob/3566e178323b99735ee086eceb3af0a609c5e3df/lib/mcp/client/modern_envelope.rb#L7-L28
[cap-php]: https://github.com/modelcontextprotocol/php-sdk/blob/616f8e54f6826f712575e10718f25ece48a9ed41/src/Client/Stateless/RequestEnvelope.php#L67-L79
[cap-ts]: https://github.com/modelcontextprotocol/typescript-sdk/blob/fae78de4b96fac9a5999e8dbbaf089750e60461f/packages/client/src/client/client.ts#L781-L805
[cap-rust]: https://github.com/modelcontextprotocol/rust-sdk/blob/f774ca2dc7751f14f4add88c7c1d02b87f15c491/crates/rmcp/src/service.rs#L1274-L1282
[cap-go]: https://github.com/modelcontextprotocol/go-sdk/blob/508fb6849e4cfed93770e5eb8c061625c98d8bcf/mcp/client.go#L548-L579
[cap-kotlin]: https://github.com/modelcontextprotocol/kotlin-sdk/blob/59fa923f3c7dc77f1e7162a370fe4fe8f59562aa/kotlin-sdk-client/src/commonMain/kotlin/io/modelcontextprotocol/kotlin/sdk/client/Client.kt#L269-L283
[cap-swift]: https://github.com/modelcontextprotocol/swift-sdk/blob/441ccb200078ac551529fd76fc3b53b3a05bd337/Sources/MCP/Client/Client.swift#L4535-L4567
[cap-dotnet]: https://github.com/modelcontextprotocol/csharp-sdk/blob/09dafc9c8723554f30367daea8fb036b050dfcda/src/ModelContextProtocol.Core/McpSessionHandler.cs#L584-L601
[cap-java]: https://github.com/modelcontextprotocol/java-sdk/blob/dbb909224e9b273f8c574afa79cdc3e4acbd3aed/mcp-core/src/main/java/io/modelcontextprotocol/modern/client/CallSettings.java#L19-L37

## Specification

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHALL**, **SHALL NOT**, **SHOULD**, **SHOULD NOT**, **RECOMMENDED**, **MAY**, and **OPTIONAL** in this document are to be interpreted as described in [BCP 14](https://www.rfc-editor.org/info/bcp14) ([RFC 2119](https://datatracker.ietf.org/doc/html/rfc2119), [RFC 8174](https://datatracker.ietf.org/doc/html/rfc8174)).

**Scope:** Every requirement below applies strictly to the protocol revision that adopts this SEP (currently `docs/specification/draft/`) and later. Published revisions (`2026-07-28`, `2025-11-25`, and earlier) are unchanged. This SEP amends [SEP-2133](./2133-extensions.md) and [SEP-3392](./3392-extension-lifecycle.md) §Identifiers and compatibility.

### 1. Mandatory Bilateral Advertisement

Every client and server that enables an extension for MCP JSON-RPC interactions **MUST** advertise it in `capabilities.extensions`:

- **Clients** **MUST** advertise enabled extensions in `_meta["io.modelcontextprotocol/clientCapabilities"].extensions`.
- **Servers** **MUST** advertise enabled extensions in `server/discover` (`result.capabilities.extensions`) and echo active extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` (see §3).
- **Placement and types:** Implementations **MUST** place extension identifiers under `capabilities.extensions` and **MUST NOT** place them directly under `capabilities` or under `capabilities.experimental`. Keys **MUST** follow the [`_meta` key naming rules](https://modelcontextprotocol.io/specification/draft/basic/index#_meta) with a mandatory prefix, and every value **MUST** be an `ExtensionSettings` JSON object.
- **Enabled-only:** Per [SEP-2133](./2133-extensions.md), extensions are disabled by default. Implementations **MUST NOT** advertise an extension disabled by configuration or policy for the target peer. Client advertisement follows §2.
- **Promotion to Core:** Per [SEP-3392](./3392-extension-lifecycle.md), once an extension moves into the core specification in revision `R`, requests declaring `R` or later use core behavior unconditionally without requiring extension advertisement.
- **Pre-connection HTTP/OAuth extensions:** Extensions whose bootstrap runs over HTTP or OAuth discovery metadata (`WWW-Authenticate`, RFC 9728 / RFC 8414, `.well-known`) **MAY** complete pre-connection bootstrap prior to `server/discover`. Pure out-of-band HTTP consumers that never issue MCP JSON-RPC requests (such as catalog crawlers fetching `io.modelcontextprotocol/server-card`, [SEP-2127](./2127-mcp-server-cards.md)) have no JSON-RPC capability requirement.

### 2. Per-Request `clientCapabilities` and Caching

An enabled capability is one the client is configured and able to support for the target server at the time of the request, whether or not the server supports it. For example, an interactive host and a headless subagent can share a transport but have different capabilities.

- Clients **MAY** restrict any capability or extension to an allowlist of servers.
- For a given client configuration and peer, the client **MUST** include the same complete set of enabled core capabilities and extensions, including their settings, in `_meta["io.modelcontextprotocol/clientCapabilities"]` on **every request**, including `server/discover`, list methods, `tools/call`, and extension-defined methods. If none are enabled, the client **MUST** send `{}`.
- Clients **MUST NOT** vary this declaration by method, target tool, or perceived relevance to the operation. For example, a headless subagent that cannot handle `elicitation` omits it on every request, not just on `tools/call`. Servers **MUST** treat omitted capabilities as unsupported for the current request.
- Clients **MUST** keep `clientCapabilities` identical across all pages of a paginated list (`cursor`) and across all retries of a Multi Round-Trip Request (`inputResponses` / `requestState`).
- **Caching (`caching.mdx`):** Clients and MCP-aware caches **MUST** include `io.modelcontextprotocol/protocolVersion` and canonicalized `io.modelcontextprotocol/clientCapabilities` in the cache key alongside `(method, params)` and **MUST NOT** serve a cached entry when either differs. This rule applies to both public and private results and does not change who may share them.

### 3. Per-Response Active `serverCapabilities`

This SEP adds an optional reserved key `"io.modelcontextprotocol/serverCapabilities"` (typed as `ServerCapabilities`) to `ResultMetaObject`.

- **Active means mutually negotiated:** An extension is active for a response if and only if the client advertised it in `clientCapabilities.extensions`, the server enabled it for that request, and both sides matched on effective `revision` (see §5).
- Whenever one or more extensions are active for a request, the server **MUST** include `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` containing every active extension mapped to its server settings object (including `"revision"` when defined).
- When no extensions are active, the server **SHOULD** omit `io.modelcontextprotocol/serverCapabilities` (or omit `extensions`).
- If an extension sent by the client is absent from `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` (or the key is absent), the client **MUST** treat that extension as not active for that response.
- **Relationship to `server/discover`:** Non-extension `ServerCapabilities` (`tools`, `resources`, `prompts`, `completions`) are not negotiated per request. Omitting them from response `_meta` does not mean the server lacks those primitives. `DiscoverResult.capabilities` remains the complete declaration of all server capabilities (on `server/discover`, `result.capabilities` lists all server-enabled extensions while `_meta["io.modelcontextprotocol/serverCapabilities"]` echoes only the mutually negotiated subset).

### 4. Settings Schemas

Every extension specification **MUST** define separate client and server settings schemas and **MUST** document fallback behavior (editorial obligations enforced in `docs/extensions/overview.mdx` §Requirements):

- **No extension-specific settings:** When a role has no extension-specific settings, the specification **MUST** state that the role defines no extension-specific properties (`{}` on the wire, aside from reserved `revision`). Any published JSON Schema for an empty role **MUST** constrain the object (for example, `{"type": "object", "additionalProperties": false}` or allowing only `"revision": {"type": "string"}`), not an unconstrained `{}`.
- **Role separation:** Clients **MUST NOT** send properties defined only for servers, and servers **MUST NOT** send properties defined only for clients.
- **Receiver tolerance:** Receivers **MUST** ignore unrecognized extension identifiers. Inside a recognized extension's settings object, receivers **MUST** ignore unrecognized and opposite-role properties (other than `revision`) without applying them.

### 5. Revision Compatibility, Validation Order, and Errors

`revision` is a reserved optional `string` property on `ExtensionSettings`.

- **Stable extensions:** Behavior follows the core protocol revision declared on the request ([SEP-3392](./3392-extension-lifecycle.md)). Both peers **MUST** still advertise the extension in `capabilities.extensions`.
- **Experimental and Beta extensions:**
  - Any breaking change under the same identifier **MUST** define or increment a distinct `revision` string in both client and server settings schemas (amending SEP-3392's `SHOULD`).
  - An absent `revision` denotes the **initial revision**. Together, an explicit string or absent `revision` forms the **effective revision**.
  - Peers implementing a revision with a defined `revision` string **MUST** include it in their settings object.
  - Peers **MUST** enable an extension only when effective revisions match, and **MUST** treat any non-matching effective revision as unsupported for that interaction.
  - When two incompatible revisions must coexist simultaneously under one core protocol revision, the extension **MUST** use a new identifier (for example, `com.example/my-extension-v2`).
- **No assumed support:** Servers **MUST NOT** assume a client supports an extension unless declared on the current request. Clients **MUST NOT** invoke extension-defined methods before observing a compatible server declaration (including required server settings such as `directoryRead: true`) in either a fresh `server/discover` result (within `ttlMs` and the same authorization context) or `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions` from a prior response.
- **Security invariant:** Implementations **MUST NOT** treat extension advertisement as an authorization or trust signal, and servers **MUST NOT** relax authentication or authorization checks based on advertised extensions.

#### Server validation order and error matrix

Servers **MUST** process `clientCapabilities.extensions` in this order:

1. Enforce authentication (`HTTP 401`) and protocol version validation (`-32022`).
2. Validate structure: if `extensions` is not a JSON object, any entry value is not a JSON object, or any `revision` property is not a `string`, return `-32602` (`Invalid params`, HTTP `400`).
3. Ignore unrecognized extension identifiers.
4. For recognized, server-enabled extensions, check effective `revision` compatibility **before** validating revision-specific fields. For a compatible revision, return `-32602` (HTTP `400`) on a known in-role property with an invalid type.
5. Dispatch according to the following matrix:

| Situation                                                                                            | Required server response                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extension-defined method, extension is not implemented or is disabled on the server for this request | `-32601` (`Method not found`, HTTP `404`)                                                                                                                   |
| Extension-defined method, extension is enabled, client omitted it or sent non-matching `revision`    | `-32021` (`MissingRequiredClientCapabilityError`, HTTP `400`) with `data.requiredCapabilities.extensions` naming the required extension and client settings |
| Any request carrying a non-matching `revision` on an **unrelated** optional extension                | Treat only the unrelated extension as unsupported and process the requested method normally                                                                 |
| Core method (`tools/list`, `tools/call`, etc.) with an omitted or incompatible optional extension    | Revert to core behavior for that extension. Return `-32021` only if the specific operation cannot execute without that capability                           |
| `server/discover` with a non-matching extension `revision`                                           | **MUST NOT** fail with `-32021` solely for an extension mismatch. Return `DiscoverResult` with the server's `capabilities.extensions`                       |

When a server requires the initial revision in `-32021`, `data.requiredCapabilities.extensions[id]` omits `revision` (for example, `{}`), and a client that sent a `revision` string **MUST** interpret absent `revision` in `-32021` as requiring the initial revision.

**Malformed server `extensions`:** If a client receives a malformed entry in `ServerCapabilities.extensions` (non-object value, non-string `revision`, or invalid type on a known server property), it **MUST** treat that extension as unsupported without failing core discovery (and if `extensions` is not an object, treat all server extensions as unsupported).

### 6. Schema and Wire Examples

#### `schema/draft/schema.ts` additions

```typescript
export interface ExtensionSettings {
  revision?: string;
  [key: string]: JSONValue;
}
```

`ClientCapabilities.extensions` and `ServerCapabilities.extensions` change from `{ [key: string]: JSONObject }` to `{ [key: string]: ExtensionSettings }`, and `ResultMetaObject` adds `"io.modelcontextprotocol/serverCapabilities"?: ServerCapabilities`.

#### Client `tools/list` request and server response

_(Examples use `"2026-07-28"` as the current `LATEST_PROTOCOL_VERSION` placeholder in `schema/draft/schema.ts`. The release workflow stamps the adopting revision date at release time.)_

Client advertises both `skills` (`{}`) and `ui` on `tools/list`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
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

The server supports `skills` (not `ui`), hides fallback skill tools, and echoes only the active extension in `_meta["io.modelcontextprotocol/serverCapabilities"]`. The list varies by client capabilities but contains no user-specific data, so the server can mark it public:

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
        "inputSchema": { "type": "object", "properties": {} }
      }
    ],
    "_meta": {
      "io.modelcontextprotocol/serverCapabilities": {
        "extensions": {
          "io.modelcontextprotocol/skills": { "directoryRead": true }
        }
      }
    },
    "ttlMs": 300000,
    "cacheScope": "public"
  }
}
```

#### Beta `revision` mismatch error (`-32021`)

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
          "com.example/workflow": { "revision": "2" }
        }
      }
    }
  }
}
```

### 7. Specification Files to Update

When accepted, the implementation PR updates:

| File                                                                 | Summary of edits                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/specification/draft/basic/versioning.mdx`                      | Qualify `server/discover` optionality for extension methods and replace `## Extension Negotiation` with §§1–5 above.                                                                                                                                 |
| `docs/specification/draft/basic/index.mdx`                           | Describe `clientCapabilities` as "All client capabilities enabled for this server, sent on every request" in both `_meta` tables. Specify `io.modelcontextprotocol/serverCapabilities` as a reserved per-response field and add the paragraph below. |
| `docs/specification/draft/server/utilities/caching.mdx`              | Add `protocolVersion` and canonicalized `clientCapabilities` to `## Cache Key`. Leave the existing cache scope rules unchanged.                                                                                                                      |
| `docs/specification/draft/server/discover.mdx`                       | Add extension negotiation to `## When to Call`, noting that a cached `DiscoverResult` or in-band `_meta["io.modelcontextprotocol/serverCapabilities"]` satisfies the prerequisite.                                                                   |
| `schema/draft/schema.ts` (+ generated `schema.json`, `schema.mdx`)   | Add `ExtensionSettings` and `ResultMetaObject["io.modelcontextprotocol/serverCapabilities"]`. Update JSDoc on `RequestMetaObject`, `ClientCapabilities.extensions`, `ServerCapabilities.extensions`, and `MissingRequiredClientCapabilityError`.     |
| `docs/extensions/overview.mdx` (+ `skills`, `events`, `auth` guides) | Require separate role schemas and fallback docs in `### Requirements`. Align `### Evolution` and `## Negotiation` with §§1–5.                                                                                                                        |
| `docs/specification/draft/changelog.mdx`                             | Add release changelog entry.                                                                                                                                                                                                                         |

In `basic/index.mdx`, add the following normative paragraph immediately after the **Per-request protocol fields** table:

> Client capabilities describe the complete set of capabilities and extensions the client has enabled for the target server at the time a request is made. Clients **MUST** include these capabilities on every request to that server and **MUST NOT** select capabilities based on the method being invoked. A client's capabilities **MAY** change over time as its configuration, policy, or ability to support a feature changes.

Use the same distinction in `basic/versioning.mdx` and the `RequestMetaObject` documentation for `io.modelcontextprotocol/clientCapabilities`: "per-request" describes when clients send the declaration, not how they select capabilities. The consistency requirements for pagination and retries in §2 still apply.

## Rationale

SDKs can reuse one declaration for a server until the client's capabilities or settings change, without mapping capabilities to methods or merging settings at each call site. This rule does not prescribe a configuration API.

### Alternatives Considered

- **Method-scoped `clientCapabilities`:** Rejected because clients cannot predict which core methods a server adapts (`skills`, `ui`, `tasks`, and `elicitation` can all affect `tools/list`, `tools/call`, `server/discover`, or `subscriptions/listen`). `elicitation.mdx` already requires declaration on each request.
- **Annotate tools with required client capabilities:** Rejected because this would fundamentally change how SDKs interpret the protocol today: instead of declaring what they support up front, clients would consult server-provided annotations to decide what to advertise for each tool. Annotations arrive in the `tools/list` response, too late to shape that list. Requirements may also depend on call arguments, and annotations do not cover non-tool methods.
- **`SHOULD` instead of `MUST` for advertisement:** Rejected because servers still could not distinguish a non-supporting client from a compliant client that omitted the extension, blocking tool-list adaptation and Beta `revision` checks.
- **Allowing one-sided opt-out for client-initiated extensions:** Rejected because even read-only extensions like Skills benefit from server adaptation on core methods, and adding client advertisement later for a breaking Beta `revision` breaks deployed clients.
- **Full `ServerCapabilities` on every response vs. `server/discover` only vs. active-only `_meta["io.modelcontextprotocol/serverCapabilities"]`:** `server/discover` alone cannot detect silent fallback, rolling-deploy backend differences, or inline `tools/call` task creation. Repeating full `ServerCapabilities` on every response adds payload bloat and duplicates `DiscoverResult.capabilities`. Active-only intersection adds zero overhead when no extension applies and is computed deterministically in SDK middleware.
- **Dedicated error code for revision mismatch:** Rejected because `MissingRequiredClientCapabilityError` (`-32021`) already carries `data.requiredCapabilities: ClientCapabilities`.

## Backward Compatibility

This SEP clarifies that clients send their complete set of enabled capabilities on every request. Most [client SDKs surveyed](#evidence-from-capability-declaration-in-client-libraries) already support this pattern, and the [Skills evidence](#evidence-from-the-skills-extension) shows that many clients already advertise Skills even without an explicit requirement. We therefore expect minimal compatibility issues from this clarification. Clients that omit enabled extensions or vary their declarations by method will need to update when adopting the new revision.

- **No changes to past protocol revisions:** Published specifications (`2026-07-28`, `2025-11-25`, and earlier) are immutable and unaffected. All new `MUST` / `MUST NOT` rules apply strictly to requests declaring the adopting protocol revision and later. Dual-version servers continue serving `2026-07-28` and legacy `2025-11-25` clients under their published rules.
- **Additive schema changes:** `ResultMetaObject["io.modelcontextprotocol/serverCapabilities"]` is optional. `ExtensionSettings` constrains only the reserved `revision` field to `string`.
- **Smooth migration for existing extensions:** Official extension repositories (`ext-skills`, `ext-events`, `ext-auth`, `ext-tasks`, `ext-apps`) update their `draft/` or Beta specs for the next revision without modifying published `2026-07-28` Stable snapshots. Mandatory receiver tolerance for unrecognized and opposite-role properties avoids breaking clients migrating from `{"directoryRead": true}` to `{}` and protects dual-era `server/discover` fallback from `-32602` false positives.

## Security Implications

- **Disclosure of private capabilities and extensions:** Advertising a private capability or extension to a public server can reveal internal tools, workflows, or configuration through its identifier or settings, even if the client never uses it. Clients can limit disclosure by enabling private capabilities and extensions only for explicitly allowlisted servers (§2).
- **Client fingerprinting:** Advertising enabled capabilities on every request widens passive fingerprinting. Extensions remain disabled by default. Clients **SHOULD** limit enabled extensions to those needed for the target server. An unauthenticated probe can use a separate client with extensions disabled.
- **Capability spoofing:** Declarations are self-reported. Implementations **MUST NOT** treat extension advertisement as a trust or authorization signal, and servers **MUST NOT** relax authentication or authorization checks based on advertised extensions.
- **Cache isolation:** Two clients using the same access token can advertise different capabilities. Even a private cache must distinguish these requests by `protocolVersion` and `clientCapabilities` (§2).
- **Error-based capability disclosure:** Disabled or unimplemented extensions return `-32601` (HTTP `404`), never `-32021`, and servers enforce authentication before capability validation.

## Reference Implementation

We will link a working prototype before acceptance ([Prototype Requirements](https://modelcontextprotocol.io/community/sep-guidelines#prototype-requirements)) and complete reference implementation plus conformance tests before Final ([SEP-2484](./2484-conformance-tests-required-for-final-seps.md)):

- **SDK prototype:** TBD
- **Conformance scenario:** TBD (`modelcontextprotocol/conformance` scenario targeting `draft` and `sep-NNNN.yaml`)

## Testing Plan

Conformance scenarios targeting `draft` will verify observable wire requirements (editorial spec-author rules in §4 are recorded as editorial exclusions in `sep-NNNN.yaml`):

1. Verify that a client sends identical `clientCapabilities` to the same server across `server/discover`, `tools/list`, calls to different tools, and extension methods until its enabled capabilities or settings change. Verify that a headless caller sharing the transport consistently omits `elicitation` and that a caller with no enabled capabilities sends `{}`.
2. Servers advertise enabled extensions in `server/discover` and echo only mutually negotiated extensions in `result._meta["io.modelcontextprotocol/serverCapabilities"].extensions`.
3. Extensions appear only under `capabilities.extensions` (never top-level or `experimental`), and senders omit opposite-role properties.
4. Error matrix checks verify every error path:
   - Disabled or unimplemented extension method returns `-32601` (`404`).
   - Enabled extension method with missing or mismatched client capability returns `-32021` (`400`), including absent `revision` for the initial revision.
   - Malformed structure or types return `-32602` (`400`).
   - `server/discover` never fails with `-32021` on a revision mismatch.
   - An unrelated extension mismatch does not fail another extension's method.
5. Receivers ignore unrecognized identifiers and opposite-role properties. Clients tolerate malformed `ServerCapabilities.extensions` without failing discovery.
6. Cache isolation: for both public and private `tools/list` results, verify that clients and MCP-aware caches do not reuse a fresh entry when only `clientCapabilities` or only `protocolVersion` changes, even with the same access token.
7. For clients supporting allowlists, enable a private extension only for server A. Verify that every request to A includes it and no request to server B discloses its identifier or settings, including `server/discover`.

## Open Questions

1. **Multi-revision Beta coexistence without a new identifier:** Single-string `revision` works as a mismatch circuit-breaker while dual-revision coexistence uses a new identifier (`-v2`) per [SEP-3392](./3392-extension-lifecycle.md). Do any Beta working groups need a server-side `supportedRevisions: string[]` mechanism to avoid flag-day cutovers under one identifier?
2. **Non-extension fields in response `_meta["io.modelcontextprotocol/serverCapabilities"]`:** Should servers be permitted (`MAY`) to include non-extension `ServerCapabilities` (`tools`, `resources`, `prompts`, `completions`) in response `_meta`, or should response `_meta` restrict `serverCapabilities` strictly to negotiated `extensions`?
