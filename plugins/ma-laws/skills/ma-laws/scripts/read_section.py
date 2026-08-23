#!/usr/bin/env python3
"""Look up and search Massachusetts statutes, constitution, and civil-procedure rules."""
from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

from corpus import ensure_corpus


class Extractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current = None
        self.in_pre = False
        self.buf = []
        self.results = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "article":
            self.current = attrs.get("id")
            self.buf = []
        elif self.current and tag == "pre":
            if self.buf:
                self.buf.append("\n\nReporter's notes\n\n")
            self.in_pre = True

    def handle_endtag(self, tag):
        if tag == "pre":
            self.in_pre = False
        elif tag == "article" and self.current:
            self.results[self.current] = "".join(self.buf)
            self.current = None

    def handle_data(self, data):
        if self.current and self.in_pre:
            self.buf.append(data)


def load(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise SystemExit(f"Missing corpus file: {path}")


def parse_citation(value: str) -> tuple[str, str]:
    value = value.strip().replace("½", "1/2")
    patterns = [
        r"(?i)(?:mass(?:achusetts)?\.?(?:\s+gen(?:eral)?\.?)?\s+laws?|m\.?g\.?l\.?|g\.?l\.?)?\s*(?:c(?:h(?:apter)?)?\.?)\s*([0-9]+[A-Z]*(?:1/2)?)\s*[,;:]?\s*(?:§+|s(?:ec(?:tion)?)?\.?)\s*([0-9][0-9A-Z. /,-]*)$",
        r"(?i)^chapter\s+([0-9]+[A-Z]*(?:1/2)?)\s*[,;:]\s*(?:section|sec\.?|§+)\s*([0-9][0-9A-Z. /,-]*)$",
    ]
    for pattern in patterns:
        match = re.search(pattern, value)
        if match:
            chapter = re.sub(r"\s+", "", match.group(1)).upper()
            section = re.sub(r"\s+", " ", match.group(2)).strip().rstrip(".,")
            return chapter, section
    raise SystemExit(
        f"Could not parse Massachusetts citation {value!r}; expected e.g. "
        "'Mass. Gen. Laws ch. 93A, § 2' or 'M.G.L. c. 260, § 2A'."
    )


def parse_rule_citation(value: str) -> str:
    value = re.sub(r"\s+", " ", value.strip())
    patterns = [
        r"(?i)^(?:mass(?:achusetts)?\.?)?\s*r(?:ules?)?\.?\s*(?:of\s+)?civ(?:il)?\.?\s*p(?:rocedure)?\.?\s*(\d+(?:\.\d+)?)$",
        r"(?i)^massachusetts\s+(?:rule|rules)\s+of\s+civil\s+procedure\s+(\d+(?:\.\d+)?)$",
        r"(?i)^(?:civil\s+procedure\s+)?rule\s+(\d+(?:\.\d+)?)$",
    ]
    for pattern in patterns:
        if match := re.match(pattern, value):
            return match.group(1)
    raise SystemExit(
        f"Could not parse Massachusetts rule citation {value!r}; expected e.g. "
        "'Mass. R. Civ. P. 12' or 'Massachusetts Rule of Civil Procedure 56'."
    )


def is_rule_citation(value: str) -> bool:
    return bool(re.search(r"(?i)\brule\b|\br\.?\s*(?:civ(?:il)?\.?)\s*p\.?", value))


def roman_to_int(value: str) -> int:
    if value.isdigit():
        return int(value)
    values = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
    total = previous = 0
    try:
        for character in reversed(value.upper()):
            current = values[character]
            total += -current if current < previous else current
            previous = max(previous, current)
    except KeyError:
        raise SystemExit(f"Invalid Roman numeral in Massachusetts Constitution citation: {value!r}")
    return total


def is_constitution_citation(value: str) -> bool:
    return bool(re.search(r"(?i)\bconst(?:itution)?\b|\bdeclaration\s+of\s+rights\b", value))


def parse_constitution_citation(value: str) -> str:
    normalized = re.sub(r"\s+", " ", value.strip())
    if re.search(r"(?i)\b(?:pmbl|preamble)\.?$", normalized):
        return "preamble"
    match = re.search(r"(?i)\b(?:amend(?:ment)?s?\.?\s*)?(?:art(?:icle)?\.?)\s*([IVXLCDM]+|\d+)\s*$", normalized)
    if match and re.search(r"(?i)\bamend", normalized):
        return f"amendment-{roman_to_int(match.group(1))}"
    match = re.search(r"(?i)\b(?:declaration\s+of\s+rights|pt\.?\s*(?:1|I|first))\s*[,;:]?\s*(?:art(?:icle)?\.?)\s*([IVXLCDM]+|\d+)\s*$", normalized)
    if match:
        return f"declaration-{roman_to_int(match.group(1))}"
    match = re.search(r"(?i)\b(?:art(?:icle)?\.?)\s*([IVXLCDM]+|\d+)\s*$", normalized)
    if match and not re.search(r"(?i)\bpt\.?\s*(?:2|II|second)\b", normalized):
        return f"declaration-{roman_to_int(match.group(1))}"
    match = re.search(
        r"(?i)\bpt\.?\s*(?:2|II|second)\s*[,;:]?\s*(?:ch(?:apter)?\.?)\s*([IVXLCDM]+|\d+)"
        r"(?:\s*[,;:]?\s*(?:§+|s(?:ec(?:tion)?)?\.?)\s*([IVXLCDM]+|\d+))?"
        r"\s*[,;:]?\s*(?:art(?:icle)?\.?)\s*([IVXLCDM]+|\d+)\s*$", normalized)
    if match:
        chapter = roman_to_int(match.group(1))
        section = roman_to_int(match.group(2)) if match.group(2) else None
        article = roman_to_int(match.group(3))
        return f"government-{chapter}-{section}-{article}" if section else f"government-{chapter}-{article}"
    raise SystemExit(
        f"Could not parse Massachusetts Constitution citation {value!r}; expected e.g. "
        "'Mass. Const. pt. 1, art. 10', 'Mass. Const. pt. 2, ch. 1, § 1, art. 1', "
        "or 'Mass. Const. amend. art. 97'."
    )


def corpus_root(argument: Path | None) -> Path:
    return argument if argument else ensure_corpus("ma-laws")


def extract_file(path: Path, anchor: str) -> str:
    parser = Extractor()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser.results.get(anchor, "")


def resolve_statute(root: Path, citation: str):
    chapter, section = parse_citation(citation)
    master = load(root / "index.json")
    chapter_entry = master["chapters"].get(chapter.casefold())
    if not chapter_entry:
        raise SystemExit(f"Massachusetts General Laws chapter {chapter} not found.")
    index_path = root / chapter_entry["path"]
    index = load(index_path)
    entry = index["sections"].get(section.casefold())
    if not entry:
        nearby = [item["sectionId"] for item in index["sections"].values()
                  if item["sectionId"].casefold().startswith(section[:1].casefold())][:20]
        raise SystemExit(f"Section {section} not found in chapter {chapter}. Nearby: {', '.join(nearby) or 'none'}")
    return entry, extract_file(index_path.parent / entry["path"], entry["anchor"])


def ruleset_index(root: Path) -> tuple[Path, dict]:
    master = load(root / "index.json")
    summary = master.get("rulesets", {}).get("MassRCivP")
    if not summary:
        raise SystemExit("The installed Massachusetts corpus does not include the Rules of Civil Procedure.")
    path = root / summary["path"]
    return path, load(path)


def constitution_index(root: Path) -> tuple[Path, dict]:
    master = load(root / "index.json")
    summary = master.get("constitutions", {}).get("MAConst")
    if not summary:
        raise SystemExit("The installed Massachusetts corpus does not include the Constitution.")
    path = root / summary["path"]
    return path, load(path)


def resolve_constitution(root: Path, citation: str):
    key = parse_constitution_citation(citation)
    index_path, index = constitution_index(root)
    entry = index["provisions"].get(key)
    if not entry:
        raise SystemExit(f"Massachusetts constitutional provision {citation!r} not found.")
    return entry, extract_file(index_path.parent / entry["path"], entry["anchor"])


def resolve_rule(root: Path, citation: str):
    number = parse_rule_citation(citation)
    index_path, index = ruleset_index(root)
    entry = index["rules"].get(number.casefold())
    if not entry:
        nearby = [item["ruleNum"] for item in index["rules"].values()
                  if item["ruleNum"].startswith(number[:1])][:20]
        raise SystemExit(f"Massachusetts Rule of Civil Procedure {number} not found. "
                         f"Nearby: {', '.join(nearby) or 'none'}")
    return entry, extract_file(index_path.parent / entry["path"], entry["anchor"])


def resolve(root: Path, citation: str):
    if is_rule_citation(citation):
        return resolve_rule(root, citation)
    if is_constitution_citation(citation):
        return resolve_constitution(root, citation)
    return resolve_statute(root, citation)


def list_chapters(root: Path):
    master = load(root / "index.json")
    for entry in master["chapters"].values():
        print(f"Chapter {entry['chapter']:<8} {entry['sectionCount']:>4} sections | {entry['sourceUrl']}")


def list_sections(root: Path, chapter: str):
    master = load(root / "index.json")
    item = master["chapters"].get(chapter.replace("½", "1/2").casefold())
    if not item:
        raise SystemExit(f"Massachusetts General Laws chapter {chapter} not found.")
    index = load(root / item["path"])
    for entry in index["sections"].values():
        print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")


def list_rules(root: Path):
    _, index = ruleset_index(root)
    for entry in index["rules"].values():
        print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")


def list_constitution(root: Path):
    _, index = constitution_index(root)
    for entry in index["provisions"].values():
        print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")


def search(root: Path, query: str, limit: int, titles_only: bool):
    if limit < 1:
        raise SystemExit("--limit must be positive")
    needle = query.casefold()
    master = load(root / "index.json")
    found = 0
    for chapter in master["chapters"].values():
        index_path = root / chapter["path"]
        index = load(index_path)
        texts = {}
        if not titles_only:
            parser = Extractor()
            parser.feed((index_path.parent / "sections.html").read_text(encoding="utf-8"))
            texts = parser.results
        for entry in index["sections"].values():
            text = texts.get(entry["anchor"], "")
            haystack = entry["title"] if titles_only else entry["title"] + "\n" + text
            position = haystack.casefold().find(needle)
            if position < 0:
                continue
            print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")
            if not titles_only:
                snippet = re.sub(r"\s+", " ", haystack[max(0, position - 70):position + len(query) + 100])
                print(f"  …{snippet}…")
            found += 1
            if found >= limit:
                return 0

    constitution = master.get("constitutions", {}).get("MAConst")
    if constitution:
        index_path = root / constitution["path"]
        index = load(index_path)
        for entry in index["provisions"].values():
            text = "" if titles_only else extract_file(index_path.parent / entry["path"], entry["anchor"])
            haystack = entry["title"] if titles_only else entry["title"] + "\n" + text
            position = haystack.casefold().find(needle)
            if position < 0:
                continue
            print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")
            if not titles_only:
                snippet = re.sub(r"\s+", " ", haystack[max(0, position - 70):position + len(query) + 100])
                print(f"  …{snippet}…")
            found += 1
            if found >= limit:
                return 0

    # Rules are stored as one HTML document per rule rather than chapter files.
    ruleset = master.get("rulesets", {}).get("MassRCivP")
    if ruleset:
        index_path = root / ruleset["path"]
        index = load(index_path)
        for entry in index["rules"].values():
            text = "" if titles_only else extract_file(index_path.parent / entry["path"], entry["anchor"])
            haystack = entry["title"] if titles_only else entry["title"] + "\n" + text
            position = haystack.casefold().find(needle)
            if position < 0:
                continue
            print(f"{entry['citation']} — {entry['title']} | {entry['sourceUrl']}")
            if not titles_only:
                snippet = re.sub(r"\s+", " ", haystack[max(0, position - 70):position + len(query) + 100])
                print(f"  …{snippet}…")
            found += 1
            if found >= limit:
                return 0
    if not found:
        print(f"No matches for {query!r}.", file=sys.stderr)
        return 1
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("citations", nargs="*")
    parser.add_argument("--root", type=Path, help="use a local references directory")
    parser.add_argument("--format", choices=["text", "json", "markdown"], default="text")
    parser.add_argument("--max-bytes", type=int)
    parser.add_argument("--search")
    parser.add_argument("--titles-only", action="store_true")
    parser.add_argument("--limit", type=int, default=50)
    parser.add_argument("--list-chapters", action="store_true")
    parser.add_argument("--list-chapter")
    parser.add_argument("--list-rules", action="store_true")
    parser.add_argument("--list-constitution", action="store_true")
    args = parser.parse_args()
    root = corpus_root(args.root)
    if args.list_chapters:
        return list_chapters(root)
    if args.list_chapter:
        return list_sections(root, args.list_chapter)
    if args.list_rules:
        return list_rules(root)
    if args.list_constitution:
        return list_constitution(root)
    if args.search:
        return search(root, args.search, args.limit, args.titles_only)
    if not args.citations:
        parser.error("provide a citation or a list/search option")
    results = []
    for citation in args.citations:
        entry, text = resolve(root, citation)
        shown = text
        if args.max_bytes and len(shown.encode("utf-8")) > args.max_bytes:
            shown = shown.encode("utf-8")[:args.max_bytes].decode("utf-8", errors="ignore") + "\n[... truncated ...]"
        results.append((entry, text, shown))
    if args.format == "json":
        print(json.dumps([{**entry, "text": text} for entry, text, _ in results], indent=2, ensure_ascii=False))
    else:
        for number, (entry, _, shown) in enumerate(results):
            if number:
                print()
            if args.format == "markdown":
                print(f"# {entry['citation']} — {entry['title']}\n\n<{entry['sourceUrl']}>\n\n{shown}")
            else:
                print(f"{entry['citation']} — {entry['title']} | {entry['textLength']:,} chars | {entry['sourceUrl']}")
                print(shown)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
