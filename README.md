<p align="center">
  <a href="https://docketdrafter.com">
    <img src="assets/docketdrafter-logo.svg" alt="DocketDrafter" width="96">
  </a>
</p>

<h1 align="center">DocketDrafter Legal Research Tools for Claude</h1>

<p align="center">
  Free, open-source tools for researching statutes, court rules, cases, and dockets in Claude
</p>

## Installation

Choose the Claude environment where you want to use the tools:

- **[Install everything in Claude Code](docs/claude-code.md)**
- **Claude Desktop or Cowork:** follow the instructions below

The tools use two different installation methods:

| Research source | Tool type | Claude Code | Claude Desktop or Cowork | API key? |
|---|---|---|---|---|
| Cases, opinions, and RECAP dockets | CourtListener MCP server | Register with `claude mcp add` | Install the `.mcpb` extension | Yes—a free CourtListener key |
| Statutes and court rules | Legal-source skills | Install from the plugin marketplace | Install from the plugin marketplace | No |

You can install either category or both. **CourtListener is not a marketplace plugin, and the legal-source skills are not MCP servers.** If you ask Claude Code to “install everything,” it must complete both installation methods described in the [Claude Code instructions](docs/claude-code.md).

## Claude Desktop or Cowork

The instructions below are for Claude Desktop and Cowork. Claude Code users should instead follow the complete [Claude Code installation guide](docs/claude-code.md); do not install or unpack the `.mcpb` for Claude Code.

## Cases and dockets: CourtListener

CourtListener by DocketDrafter searches opinions and RECAP dockets, downloads public court
materials, and saves the results in a research library on your computer.

### Install the extension

1. Get a free API key from [CourtListener](https://www.courtlistener.com/profile/api-token/).
2. [Download `courtlistener.mcpb`](https://github.com/DocketDrafter/docketdrafter-plugins/releases/latest/download/courtlistener.mcpb).
3. Double-click the downloaded file. If macOS asks which application to use, choose **Claude**.
4. Click **Install**, paste your API key, and choose where to save your research. The default is
   `Documents/CourtListener Library`.
5. Save and enable the extension, then start a new conversation.

After updating the extension, quit and reopen Claude before starting a new conversation.

<p align="center">
  <a href="https://youtu.be/yw3V6mhgk1U">
    <img src="assets/courtlistener-cowork-tutorial.png" alt="Watch the CourtListener installation and use tutorial" width="700">
  </a>
</p>

[Watch the installation and use tutorial on YouTube →](https://youtu.be/yw3V6mhgk1U)

## Statutes and court rules

### 1. Allow legal-library downloads

Before using these plugins, open **Claude Settings → Capabilities → Domain allowlist**. Then either:

- Add `public-corpora.docketdrafter.com` under **Additional allowed domains** (recommended); or
- Change the dropdown to **All domains**.

> [!IMPORTANT]
> Without one of these settings, Claude Cowork cannot download the legal materials and the
> plugins will not work. If **All domains** is already selected, you do not need to add the
> DocketDrafter domain separately.

<p align="center">
  <img src="assets/claude-corpus-domain-allowlist.png" alt="Claude Settings showing public-corpora.docketdrafter.com under Additional allowed domains" width="900">
</p>

### 2. Add the DocketDrafter marketplace

1. Open **Customize** in Claude Cowork and select **Plugins**.
2. Add a marketplace from a repository.
3. Enter `DocketDrafter/docketdrafter-plugins`.
4. Install and enable the plugins you want.
5. Start a new conversation.

The first time you use a plugin, Claude downloads and verifies its legal library. After that,
the plugin uses the copy installed in that environment.

<p align="center">
  <a href="https://youtu.be/2k8PBYFlorQ">
    <img src="assets/legal-libraries-cowork-tutorial.png" alt="Watch the DocketDrafter Legal Libraries installation and use tutorial" width="700">
  </a>
</p>

[Watch the installation and use tutorial on YouTube →](https://youtu.be/2k8PBYFlorQ)

### Available plugins

| Plugin | Includes |
|---|---|
| **U.S. Code** | Federal statutes |
| **New York Laws** | State statutes, Constitution, NYC Administrative Code, and selected court rules |
| **Florida Laws** | State statutes, Constitution, and statewide court rules |
| **Indiana Laws** | State code and Constitution |
| **Illinois Laws** | Compiled statutes and Illinois Supreme Court Rules |
| **Ohio Laws** | Revised Code and Constitution |
| **Massachusetts Laws** | General Laws, Constitution, and Rules of Civil Procedure |
| **Federal Court Rules** | Federal rules and selected district local and ECF rules |

See [Corpus coverage and currency](docs/corpus-coverage.md) for sources, dates, omissions, and
rule-set details.

## Privacy and local storage

- Statute and rules plugins download their legal libraries directly from DocketDrafter's public
  download domain and use the installed copy for later research.
- CourtListener searches go directly from your computer to CourtListener. DocketDrafter does not
  operate an intermediary research server.
- CourtListener opinions and court documents are saved in the folder you select, so you can open
  and reuse them outside Claude.
- Your CourtListener API key is stored by Claude using your operating system's secure credential
  storage; it is not pasted into conversations.

## Important limitations

These tools are research aids, not substitutes for checking authoritative sources. The statute
libraries generally omit annotations, editorial commentary, and some historical material. Local
court-rule coverage is selected rather than comprehensive. Always verify current law, filing
requirements, and deadlines against an official source.

## Practical guides for lawyers

- [Claude for Lawyers: legal research, drafting, and practical workflows](https://docketdrafter.com/claude-for-lawyers)
- [How to search CourtListener with Claude](https://docketdrafter.com/blog/how-to-search-courtlistener-with-claude)
- [How to check legal citations with Claude using full-text court opinions](https://docketdrafter.com/blog/how-to-check-legal-citations-with-claude)
- [How to research federal and local court rules with Claude](https://docketdrafter.com/blog/how-to-research-federal-local-court-rules-with-claude)
- [How to research the U.S. Code with Claude](https://docketdrafter.com/blog/how-to-research-us-code-with-claude)

## Developer and coverage documentation

- [Install everything in Claude Code](docs/claude-code.md)
- [Corpus coverage and currency](docs/corpus-coverage.md)
- [Technical architecture and development](docs/technical-architecture.md)
- [Version-controlled corpus data and builders](https://github.com/DocketDrafter/docketdrafter-plugin-content)

## About DocketDrafter

[DocketDrafter](https://docketdrafter.com) builds practical tools and playbooks that help
attorneys use Claude and other AI systems for legal research, drafting, and document workflows.

Questions, feedback, or ideas for another tool? Email
[tommy@docketdrafter.com](mailto:tommy@docketdrafter.com). For tutorials, visit the
[DocketDrafter YouTube channel](https://www.youtube.com/@DocketDrafter).

## License

These tools are available under the [BSD 3-Clause License](LICENSE).
Copyright © 2026 Avize LLC d/b/a DocketDrafter.
