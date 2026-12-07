#!/usr/bin/env python3
"""Check repository Markdown links and architecture decision records offline."""

from __future__ import annotations

import bisect
import html
import posixpath
import re
import string
import subprocess
import sys
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit


MARKDOWN_SUFFIXES = {".md", ".markdown"}
ADR_DIR = PurePosixPath("docs/adr")
ADR_INDEX = ADR_DIR / "README.md"
ADR_NAME = re.compile(r"([0-9]{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md")
ADR_MENTION = re.compile(r"(?<![\w.-])[0-9]{4}-[a-z0-9_-]+\.(?:md|markdown)(?![\w-])", re.I)
FENCE = re.compile(r"^[ \t]{0,3}(`{3,}|~{3,})(.*)$")
REFERENCE = re.compile(r"^ {0,3}\[((?:\\.|[^\[\]\\])+)]\:[ \t]*", re.M)
ATX_HEADING = re.compile(r"^ {0,3}#{1,6}(?:[ \t]+(.*)|$)")
ESCAPE = re.compile(r"\\([" + re.escape(string.punctuation) + r"])")
INLINE_IGNORED = re.compile(
    r"<!--[\s\S]*?(?:-->|\Z)|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)"
)
HTML_ANCHOR = re.compile(
    r"<a\b[^<>]*?\s(?:name|id)\s*=\s*(?:\"([^\"]+)\"|'([^']+)'|([^\s>]+))", re.I
)
OPEN_BRACKET = re.compile(r"\\[\[\\]|\[")
BALANCED_BRACKETS = re.compile(r"\\[\[\]\\]|[\[\]]|\n[ \t]*\n")
INLINE_SPACE = re.compile(r"[ \t]*(?:\n[ \t]*)?")
INDEX_COLUMNS = ["Number", "Title", "Status", "Date", "Superseded by"]


@dataclass(frozen=True)
class Link:
    start: int
    end: int
    label: str
    destination: str | None = None
    reference: str | None = None


@dataclass(frozen=True, order=True)
class Issue:
    path: PurePosixPath
    line: int
    message: str

    def __str__(self):
        return f"{self.path}:{self.line}: {self.message}"


def git(directory, *args):
    return subprocess.check_output(["git", "-C", str(directory), *args])


def markdown_source(source):
    """Hide Markdown block syntax that cannot contain links or headings."""
    lines = []
    fence = None
    list_indent = None
    in_comment = False
    for line in source.splitlines():
        content = re.sub(r"^(?: {0,3}>[ \t]?)+", "", line)
        if fence:
            if content.strip().startswith(fence) and not content.strip().strip(fence[0]):
                fence = None
            lines.append("")
            continue

        if in_comment:
            _, closure, content = content.partition("-->")
            if not closure:
                lines.append("")
                continue
            in_comment = False

        item = re.match(r"^( *)(?:[-+*]|\d+[.)])[ \t]+", content)
        if item:
            list_indent = item.end()
        elif content.strip() and list_indent is not None:
            if len(content) - len(content.lstrip(" ")) >= list_indent:
                content = content[list_indent:]
            else:
                list_indent = None

        opening = FENCE.match(content[item.end():] if item else content)
        if opening and not (opening[1][0] == "`" and "`" in opening[2]):
            fence = opening[1]
            lines.append("")
            continue
        if content.startswith(("    ", "\t")):
            lines.append("")
            continue

        for match in reversed(list(INLINE_IGNORED.finditer(content))):
            if match[0].startswith("<!--"):
                in_comment = in_comment or not match[0].endswith("-->")
                content = content[:match.start()] + content[match.end():]
        lines.append(content)
    return "\n".join(lines)


def mask_inline_code(text):
    return INLINE_IGNORED.sub(lambda match: re.sub(r"[^\n]", " ", match[0]), text)


def scan_destination(text, start):
    if start < len(text) and text[start] == "<":
        match = re.match(r"<((?:\\[^\n]|[^<>\n\\])*)>", text[start:])
        if match:
            return match[1], start + match.end()
        return None, start

    end = start
    depth = 0
    while end < len(text) and not text[end].isspace():
        char = text[end]
        if char == "\\" and end + 1 < len(text) and text[end + 1] in string.punctuation:
            end += 2
            continue
        if char == ")" and not depth:
            break
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        end += 1
    return (None if depth else text[start:end]), end


def scan_title(text, start):
    delimiters = {'"': '"', "'": "'", "(": ")"}
    if start >= len(text) or text[start] not in delimiters:
        return None
    close = delimiters[text[start]]
    for match in re.finditer(r"\\[\s\S]|\n[ \t]*\n|[^\\]", text[start + 1:]):
        if match[0].count("\n") > 1:
            return None
        if match[0] == close:
            return start + 1 + match.end()
    return None


def reference_key(label):
    return " ".join(label.split()).casefold()


def scan_definitions(text, issues, path):
    definitions = {}
    targets = []
    body = text
    for match in REFERENCE.finditer(mask_inline_code(text)):
        label = text[match.start(1):match.end(1)]
        if label.startswith("^"):
            continue
        start = INLINE_SPACE.match(text, match.end()).end()
        destination, end = scan_destination(text, start)
        tail_end = text.find("\n", end)
        if tail_end == -1:
            tail_end = len(text)
        tail = text[end:tail_end].strip()
        line = text.count("\n", 0, match.start()) + 1
        if destination is None or end == start or (tail and scan_title(tail, 0) != len(tail)):
            issues.append(Issue(path, line, f"invalid link definition [{label}]"))
            continue
        if not tail:
            title_start = INLINE_SPACE.match(text, tail_end).end()
            title_end = scan_title(text, title_start)
            if title_end is not None:
                line_end = text.find("\n", title_end)
                line_end = line_end if line_end != -1 else len(text)
                if not text[title_end:line_end].strip():
                    tail_end = line_end
        definitions.setdefault(reference_key(label), destination)
        targets.append((line, destination))
        body = body[:match.start()] + re.sub(r"[^\n]", " ", body[match.start():tail_end]) + body[tail_end:]
    return definitions, targets, body


def brackets_end(text, start):
    depth = 0
    for match in BALANCED_BRACKETS.finditer(text, start):
        if match[0].startswith("\n"):
            return None
        if match[0] == "[":
            depth += 1
        elif match[0] == "]":
            depth -= 1
            if depth == 0:
                return match.start()
    return None


def scan_links(text, masked, definitions):
    """Read inline links and reference uses while preserving source offsets."""
    position = 0
    while match := OPEN_BRACKET.search(masked, position):
        start = match.start()
        position = match.end()
        if match[0] != "[":
            continue
        end = brackets_end(masked, start)
        if end is None:
            continue
        label = text[start + 1:end]
        after = end + 1
        link = None
        if masked[after:after + 1] == "(":
            dest_start = INLINE_SPACE.match(text, after + 1).end()
            destination, dest_end = scan_destination(text, dest_start)
            rest = INLINE_SPACE.match(text, dest_end).end()
            if rest > dest_end and (title_end := scan_title(text, rest)) is not None:
                rest = INLINE_SPACE.match(text, title_end).end()
            if destination is not None and masked[rest:rest + 1] == ")":
                link = Link(start, rest + 1, label, destination)
        elif masked[after:after + 1] == "[":
            reference_end = brackets_end(masked, after)
            if reference_end is not None:
                reference = text[after + 1:reference_end] or label
                link = Link(start, reference_end + 1, label, reference=reference)
        elif reference_key(label) in definitions:
            link = Link(start, after, label, reference=label)

        if link is not None:
            for nested in scan_links(label, masked[start + 1:end], definitions):
                yield Link(
                    start + 1 + nested.start,
                    start + 1 + nested.end,
                    nested.label,
                    nested.destination,
                    nested.reference,
                )
            yield link
            position = link.end


def heading_text(value, definitions):
    links = sorted(scan_links(value, mask_inline_code(value), definitions), key=lambda link: link.start)
    for link in reversed(links):
        if not any(other.start < link.start and link.end <= other.end for other in links):
            start = link.start - (value[link.start - 1:link.start] == "!")
            replacement = "" if start < link.start else heading_text(link.label, definitions)
            value = value[:start] + replacement + value[link.end:]

    value = re.sub(r"<([A-Za-z][A-Za-z0-9+.-]*:[^<>\s]+|[^ <>]+@[^ <>]+)>", r"\1", value)
    value = re.sub(r"</?[A-Za-z][^<>]*>", "", value)
    parts = []
    start = 0
    for match in INLINE_IGNORED.finditer(value):
        parts.append(strip_emphasis(value[start:match.start()]))
        if match[1]:
            parts.append(match[0][len(match[1]):-len(match[1])].replace("\n", " ").strip(" "))
        start = match.end()
    parts.append(strip_emphasis(value[start:]))
    return html.unescape("".join(parts)).strip()


def strip_emphasis(value):
    value = re.sub(r"(?<![\w\\])(_{1,3})(?=\S)(.+?)(?<=\S)\1(?!\w)", r"\2", value)
    return ESCAPE.sub(r"\1", value)


def heading_anchors(text, definitions):
    anchors = set()
    heading_counts = {}
    paragraph = []
    for line in text.splitlines():
        atx = ATX_HEADING.fullmatch(line)
        if atx:
            title = re.sub(r"[ \t]+#+[ \t]*$", "", atx[1] or "")
        elif paragraph and re.fullmatch(r" {0,3}(=+|-+)[ \t]*", line):
            title = " ".join(paragraph)
        else:
            if not line.strip() or re.match(r"^\s*(?:[-*+] |\d+[.)] |\||<)", line):
                paragraph.clear()
            else:
                paragraph.append(line.strip())
            continue
        paragraph.clear()
        base = "".join(
            char for char in heading_text(title, definitions).lower()
            if char in " -" or unicodedata.category(char) in {"Nd", "Nl", "Pc"}
            or unicodedata.category(char).startswith(("L", "M"))
        ).replace(" ", "-")
        slug = base
        while slug in heading_counts:
            heading_counts[base] += 1
            slug = f"{base}-{heading_counts[base]}"
        heading_counts[slug] = 0
        anchors.add(slug)
    return anchors | {
        html.unescape(next(group for group in match.groups() if group is not None))
        for match in HTML_ANCHOR.finditer(mask_inline_code(text))
    }


def local_target(source, destination):
    url = urlsplit(html.unescape(ESCAPE.sub(r"\1", destination)))
    if url.scheme or url.netloc:
        return None
    path = unquote(url.path)
    if not path:
        return source, unquote(url.fragment)
    base = "" if path.startswith("/") else str(source.parent)
    return PurePosixPath(posixpath.normpath(posixpath.join(base, path.lstrip("/")))), unquote(url.fragment)


def check_links(root, files, documents, issues):
    directories = {parent for path in files for parent in path.parents}
    for path, (_, destinations) in documents.items():
        for line, destination in destinations:
            try:
                target = local_target(path, destination)
            except ValueError:
                issues.append(Issue(path, line, f"invalid link destination {destination!r}"))
                continue
            if target is None:
                continue
            target_path, fragment = target
            if target_path not in files and target_path not in directories:
                issues.append(Issue(path, line, f"missing link target {destination!r}"))
                continue
            if not fragment:
                continue
            if target_path in directories:
                target_path = target_path / "README.md"
            if target_path in documents and fragment in documents[target_path][0]:
                continue
            if re.fullmatch(r"L[1-9][0-9]*(?:-L[1-9][0-9]*)?", fragment) and target_path in files:
                target_file = root / target_path
                if not target_file.is_file() or target_file.is_symlink():
                    continue
                with target_file.open("rb") as file:
                    line_count = sum(1 for _ in file)
                bounds = [int(bound) for bound in re.findall(r"\d+", fragment)]
                if bounds[0] > bounds[-1] or bounds[-1] > line_count:
                    issues.append(Issue(path, line, f"missing line anchor in {destination!r}"))
            elif target_path in documents or target_path not in files:
                issues.append(Issue(path, line, f"missing anchor in {destination!r}"))


def read_markdown(path, source, issues):
    text = markdown_source(source)
    definitions, destinations, body = scan_definitions(text, issues, path)
    newlines = [index for index, character in enumerate(text) if character == "\n"]
    for link in scan_links(text, mask_inline_code(body), definitions):
        line = bisect.bisect_right(newlines, link.start) + 1
        if link.reference is not None:
            if reference_key(link.reference) not in definitions:
                issues.append(Issue(path, line, f"undefined link reference [{link.reference}]"))
            # A reference definition's target is checked once at its definition.
        else:
            destinations.append((line, link.destination))
    return heading_anchors(body, definitions), destinations


def index_link(cell):
    links = list(scan_links(cell, mask_inline_code(cell), {}))
    if len(links) != 1 or links[0].start != 0 or links[0].end != len(cell) or links[0].destination is None:
        return None, None
    link = links[0]
    try:
        target = local_target(ADR_INDEX, link.destination)
    except ValueError:
        return None, None
    return (target[0] if target else None), link.label


def check_adrs(sources, issues):
    records = {}
    supersedes = {}
    for path, source in sources.items():
        if path.parent != ADR_DIR or path.name in {ADR_INDEX.name, "template.md"}:
            continue
        name = ADR_NAME.fullmatch(path.name)
        if not name:
            issues.append(Issue(path, 1, "expected an ADR filename in NNNN-slug.md form"))
            continue
        number = int(name[1])
        title = re.search(r"^# ([0-9]{4})\. ([^\n]+)$", source, re.M)
        if not title or title[1] != name[1]:
            issues.append(Issue(path, 1, "ADR heading must give its filename number and title"))
        metadata = dict(re.findall(r"^- \*\*(Status|Date|Supersedes)\*\*[ \t]+([^\n]+)$", source, re.M))
        for field in ("Status", "Date"):
            if field not in metadata:
                issues.append(Issue(path, 1, f"ADR is missing {field} metadata"))
        records[path] = (number, title[2].strip() if title else "", metadata.get("Status"), metadata.get("Date"))
        prior = metadata.get("Supersedes", "—").strip()
        if prior != "—":
            supersedes[path] = prior

    counts = Counter(record[0] for record in records.values())
    for number, count in sorted(counts.items()):
        if count > 1:
            issues.append(Issue(ADR_INDEX, 1, f"duplicate ADR number {number:04d}"))
    missing = set(range(1, max(counts, default=0) + 1)).difference(counts)
    if missing or 0 in counts:
        numbers = ", ".join(f"{number:04d}" for number in sorted(missing))
        detail = f"missing {numbers}" if numbers else "found 0000"
        issues.append(Issue(ADR_INDEX, 1, f"ADR numbers must be contiguous starting at 0001 ({detail})"))

    if ADR_INDEX not in sources:
        issues.append(Issue(ADR_INDEX, 1, "missing ADR index"))
        return

    rows = {}
    replacements = {}
    has_header = False
    in_table = False
    for line_number, line in enumerate(sources[ADR_INDEX].splitlines(), 1):
        stripped = line.strip()
        if "|" not in stripped:
            in_table = False
            continue
        cells = [cell.strip() for cell in re.split(r"(?<!\\)\|", stripped.removeprefix("|").removesuffix("|"))]
        if in_table and all(re.fullmatch(r":?-+:?", cell) for cell in cells):
            continue
        if cells == INDEX_COLUMNS:
            has_header = True
            in_table = True
            continue
        if not in_table:
            continue
        if len(cells) != len(INDEX_COLUMNS):
            issues.append(Issue(ADR_INDEX, line_number, "invalid ADR index row"))
            continue
        number, title_link, status, date, replacement = cells
        target, label = index_link(title_link)
        if target not in records:
            issues.append(Issue(ADR_INDEX, line_number, f"index row {number} does not link to an ADR"))
            continue
        if target in rows:
            issues.append(Issue(ADR_INDEX, line_number, f"duplicate index row for {target.name}"))
        rows[target] = line_number
        actual_number, actual_title, actual_status, actual_date = records[target]
        if (number, label, status, date) != (f"{actual_number:04d}", actual_title, actual_status, actual_date):
            issues.append(Issue(ADR_INDEX, line_number, f"index metadata does not match {target.name}"))
        if replacement != "—":
            next_path, _ = index_link(replacement)
            if next_path not in records or records[next_path][0] <= actual_number:
                issues.append(Issue(ADR_INDEX, line_number, f"Superseded by must link to a later ADR for {target.name}"))
            else:
                replacements[target] = next_path

    if not has_header:
        issues.append(Issue(ADR_INDEX, 1, "missing ADR index table"))
    for path in sorted(records.keys() - rows.keys()):
        issues.append(Issue(ADR_INDEX, 1, f"missing index row for {path.name}"))
    for path, prior in supersedes.items():
        target, _ = index_link(prior)
        if target not in records or replacements.get(target) != path:
            issues.append(Issue(path, 1, "Supersedes link does not match the previous ADR's index row"))
    for prior, replacement in replacements.items():
        if index_link(supersedes.get(replacement, ""))[0] != prior:
            issues.append(Issue(ADR_INDEX, rows[prior], f"Superseded by does not match {replacement.name}'s Supersedes link"))

    names = {path.name for path in records}
    for path, source in sources.items():
        for line, content in enumerate(source.splitlines(), 1):
            for mention in ADR_MENTION.findall(content):
                if mention not in names:
                    issues.append(Issue(path, line, f"unknown ADR filename {mention!r}"))


def check_repository(root):
    paths = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    files = {PurePosixPath(path) for path in paths.decode("utf-8", errors="surrogateescape").split("\0") if path}
    files = {
        path for path in files
        if not any((root / parent).is_symlink() for parent in path.parents)
        and ((root / path).exists() or (root / path).is_symlink())
    }
    sources = {}
    documents = {}
    issues = []
    for path in sorted(files):
        full_path = root / path
        if path.suffix.lower() not in MARKDOWN_SUFFIXES or not full_path.is_file() or full_path.is_symlink():
            continue
        try:
            source = full_path.read_text(encoding="utf-8-sig")
        except UnicodeError:
            issues.append(Issue(path, 1, "Markdown must be UTF-8 encoded"))
            continue
        sources[path] = source
        documents[path] = read_markdown(path, source, issues)
    check_links(root, files, documents, issues)
    check_adrs(sources, issues)
    return issues


def main():
    try:
        root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel").decode().rstrip("\r\n"))
        issues = check_repository(root)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"docs-check: {error}", file=sys.stderr)
        return 2
    for issue in sorted(set(issues)):
        print(issue, file=sys.stderr)
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
