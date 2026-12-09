---
title: SDKs
description: Official SDKs for building with Model Context Protocol
---

Build MCP servers and clients using our official SDKs. SDKs are classified into tiers based on feature completeness, protocol support, and maintenance commitment. Learn more about [SDK tiers](/community/sdk-tiers).

## Available SDKs

| SDK                                                                                             | Repository                                                                                    |                                                   Tier |
| :---------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | -----------------------------------------------------: |
| {{< icon icon="square-js" size="24" >}} &nbsp; [TypeScript](https://ts.sdk.modelcontextprotocol.io) | [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="python" size="24" >}} &nbsp; [Python](https://py.sdk.modelcontextprotocol.io)        | [modelcontextprotocol/python-sdk](https://github.com/modelcontextprotocol/python-sdk)         |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="square-c" size="24" >}} &nbsp; [C#](https://csharp.sdk.modelcontextprotocol.io)      | [modelcontextprotocol/csharp-sdk](https://github.com/modelcontextprotocol/csharp-sdk)         |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="golang" size="24" >}} &nbsp; [Go](https://go.sdk.modelcontextprotocol.io)            | [modelcontextprotocol/go-sdk](https://github.com/modelcontextprotocol/go-sdk)                 |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="rust" size="24" >}} &nbsp; [Rust](https://rust.sdk.modelcontextprotocol.io)          | [modelcontextprotocol/rust-sdk](https://github.com/modelcontextprotocol/rust-sdk)             |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="gem" size="24" >}} &nbsp; [Ruby](https://ruby.sdk.modelcontextprotocol.io)           | [modelcontextprotocol/ruby-sdk](https://github.com/modelcontextprotocol/ruby-sdk)             |   {{< badge color="blue" shape="pill" >}}Tier&nbsp;1{{< /badge >}} |
| {{< icon icon="java" size="24" >}} &nbsp; [Java](https://java.sdk.modelcontextprotocol.io)          | [modelcontextprotocol/java-sdk](https://github.com/modelcontextprotocol/java-sdk)             | {{< badge color="purple" shape="pill" >}}Tier&nbsp;2{{< /badge >}} |
| {{< icon icon="swift" size="24" >}} &nbsp; Swift                                                    | [modelcontextprotocol/swift-sdk](https://github.com/modelcontextprotocol/swift-sdk)           | {{< badge color="orange" shape="pill" >}}Tier&nbsp;3{{< /badge >}} |
| {{< icon icon="php" size="24" >}} &nbsp; [PHP](https://php.sdk.modelcontextprotocol.io)             | [modelcontextprotocol/php-sdk](https://github.com/modelcontextprotocol/php-sdk)               | {{< badge color="orange" shape="pill" >}}Tier&nbsp;3{{< /badge >}} |
| {{< icon icon="square-k" size="24" >}} &nbsp; [Kotlin](https://kotlin.sdk.modelcontextprotocol.io)  | [modelcontextprotocol/kotlin-sdk](https://github.com/modelcontextprotocol/kotlin-sdk)         | {{< badge color="orange" shape="pill" >}}Tier&nbsp;3{{< /badge >}} |

See [SDK Tiering System](/community/sdk-tiers) for details on what each tier means.

## Getting Started

Each SDK follows the idioms and best practices of its language. SDKs adopt new protocol revisions on their own schedules, so check each SDK's documentation for the revisions it supports. All SDKs support:

- Creating MCP servers that expose tools, resources, and prompts
- Building MCP clients that can connect to any MCP server
- Local and remote transport protocols
- Protocol compliance with type safety

Visit the SDK page for your chosen language to find installation instructions, documentation, and examples.

## Next Steps

Ready to start building with MCP? Choose your path:

{{< cardgroup cols="2" >}}
  {{< card title="Build a Server" icon="server" href="/docs/2026-07-28/develop/build-server" >}}
    Learn how to create your first MCP server
  {{< /card >}}
  {{< card title="Build a Client" icon="computer" href="/docs/2026-07-28/develop/build-client" >}}
    Create applications that connect to MCP servers
  {{< /card >}}
{{< /cardgroup >}}
