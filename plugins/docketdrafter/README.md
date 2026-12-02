# DocketDrafter

DocketDrafter is your firm's drafting workspace in Claude: draft and revise filings, letters and forms in your
firm's format, and get back a finished Word document or PDF to review.

## Install

In Claude Code:

```
/plugin install docketdrafter --marketplace DocketDrafter/docketdrafter-plugins
```

In Claude Cowork, add the marketplace `DocketDrafter/docketdrafter-plugins` and install DocketDrafter from it.

## What this plugin adds

- **The DocketDrafter connector**, the same one you can add on its own. If you already have it, nothing changes.
- **A private work record, only if you ask for it.** Tell Claude "record my work in DocketDrafter".
  From then on, each conversation with DocketDrafter is saved to your own work record: what you asked, every tool
  Claude used and what it returned, and Claude's answers. It is the record of what was read and checked during drafting.
  You can turn it off the same way.

**What stays on your computer.** So that a recorded conversation includes its start, the plugin keeps each
conversation's activity on your computer until DocketDrafter confirms whether you record. If you don't, it is deleted
then, or when the conversation ends, and nothing leaves your computer. If you do, it is sent only to DocketDrafter.

See https://docs.docketdrafter.com/mcp/work-record for more details.

Recording works in Claude Cowork and Claude Code. It does not work in claude.ai chat, where plugins do not run.
