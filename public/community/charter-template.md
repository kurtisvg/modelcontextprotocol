# Group Charter Template

> The charter template for MCP working groups and interest groups, and how to submit a charter.

This page gives the charter template that every working group and interest group must follow and explains how to submit a charter. The template was adopted by [SEP-2149](/seps/2149), a Specification Enhancement Proposal (SEP), and is changed, together with the rules in [Working Groups and Interest Groups](/community/working-interest-groups), by a Process SEP. Each charter lives at `docs/community/working-groups/<name>.mdx` or `docs/community/interest-groups/<name>.mdx` in the [modelcontextprotocol repository](https://github.com/modelcontextprotocol/modelcontextprotocol), records only the group's mission, scope, leadership, membership and operations, and does not restate those rules, which apply to every group. Sections marked **(WG only)** are required for working groups and optional for interest groups. To start a group, see [Forming a group](/community/working-interest-groups#forming-a-group).

## Submitting a charter

- The group must already be sponsored under [Forming a group](/community/working-interest-groups#forming-a-group).
- Copy the template below into the charter file and replace the placeholders. Delete the `` guidance comments or leave them as written: HTML comments break the MDX build, and `npm run format` corrupts a `` comment that spans lines.
- Run `npm run prep`, then push.
- Open a pull request that adds the charter file, a navigation entry under Working Groups or Interest Groups in `docs/docs.json`, and a line under [Current groups](/community/working-interest-groups#current-groups).
- A Core Maintainer will review the pull request, as outlined in the [Amending or retiring a group](/community/working-interest-groups#amending-or-retiring-a-group) requirements.
- Later changes follow [Amending or retiring a group](/community/working-interest-groups#amending-or-retiring-a-group) and add a row to the charter's Changelog.

<Note>
  [Transports](/community/working-groups/transports) and
  [Security](/community/interest-groups/security) are filled-in examples, for a
  working group and an interest group respectively.
</Note>

## Template

```mdx
---
title: <Group Name> Charter
description: Charter for the MCP <Group Name> <Working Group | Interest Group>.
---

## Group Type



**Working Group** | **Interest Group**

## Mission Statement




## Scope

### In Scope




### Out of Scope



### Related Groups



## Leadership



| Role | Name | Organization | GitHub | Term |
| ---- | ---- | ------------ | ------ | ---- |
|      |      |              |        |      |

## Authority & Decision Rights (WG only)





| Decision Type                       | Authority Level                                        |
| ----------------------------------- | ------------------------------------------------------ |
| Meeting logistics & scheduling      | WG Leads (autonomous)                                  |
| Proposal prioritization within WG   | WG Leads (autonomous)                                  |
| SEP triage & closure (in scope)     | WG Leads (autonomous, with documented rationale)       |
| Technical design within scope       | WG consensus                                           |
| Spec changes (additive)             | WG consensus → Core Maintainer approval                |
| Spec changes (breaking/fundamental) | WG consensus → Core Maintainer approval + wider review |
| Scope expansion                     | Core Maintainer approval required                      |
| WG Member approval                  | WG Member sponsors                                     |

## Membership




| Name | Organization | GitHub | Discord | Level |
| ---- | ------------ | ------ | ------- | ----- |
|      |              |        |         |       |

## Operations




| Meeting         | Frequency | Duration | Purpose                               |
| --------------- | --------- | -------- | ------------------------------------- |
| Working Session |           |          | Technical discussion, proposal review |
| Office Hours    |           |          | Open Q&A for newcomers and observers  |

## Deliverables & Success Metrics (WG only)



### Active Work Items

| Item           | Status                       | Target Date | Champion |
| -------------- | ---------------------------- | ----------- | -------- |
| SEP-XXXX: Name | draft / in-review / accepted |             |          |

### Success Criteria



## Changelog

| Date | Change |
| ---- | ------ |
|      |        |
```
