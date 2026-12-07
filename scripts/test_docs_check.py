"""Exercise the docs checker against disposable Git working trees."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from textwrap import dedent


CHECKER = Path(__file__).with_name("docs-check.py").resolve()
INDEX_HEADER = """# Architecture decision records

| Number | Title | Status | Date | Superseded by |
| --- | --- | --- | --- | --- |
"""
FIRST_ROW = "| 0001 | [First decision](0001-first.md) | Accepted | 2026-12-07 | — |\n"


class DocsCheckTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name)
        self.git("init", "-q")
        self.write_adr("0001-first", "First decision")
        self.write("docs/adr/README.md", INDEX_HEADER + FIRST_ROW)
        self.git("add", ".")

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.repo, check=True, capture_output=True)

    def write(self, name, contents):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(dedent(contents).lstrip("\n"), encoding="utf-8")

    def write_adr(self, name, title, *, supersedes=""):
        self.write(
            f"docs/adr/{name}.md",
            f"# {name[:4]}. {title}\n\n- **Status** Accepted\n- **Date** 2026-12-07\n" + supersedes,
        )

    def run_checker(self, *, cwd=None):
        return subprocess.run(
            [sys.executable, str(CHECKER)],
            cwd=self.repo / cwd if cwd else self.repo,
            capture_output=True,
            text=True,
        )

    def assert_passes(self, **kwargs):
        result = self.run_checker(**kwargs)
        self.assertEqual(result.returncode, 0, result.stderr)

    def assert_fails_with(self, *messages):
        result = self.run_checker()
        self.assertEqual(result.returncode, 1, result.stderr)
        for message in messages:
            self.assertIn(message, result.stderr)
        return result.stderr

    def test_resolves_local_paths_images_and_git_hub_heading_anchors(self):
        self.write("assets/map.svg", "<svg />\n")
        self.write("assets/file.txt", "first\nsecond\n")
        self.write("assets/diagram(draft).svg", "<svg />\n")
        self.write(
            "notes/Setup Guide.markdown",
            """
            # _Leitfaden_ Straße Θ!
            ## Setup
            ## Setup-1
            ## Setup

            `Node_JS` extras
            ----------------

            ## A [linked **label**](../assets/file.txt) &amp; `code_tag`

            <a name="custom-anchor"></a>

            [Same page](#setup-2)
            """,
        )
        self.write(
            "README.md",
            r"""
            # Overview

            [Unicode](notes/Setup%20Guide.markdown#leitfaden-stra%C3%9Fe-%CE%B8)
            [Setext](<notes/Setup Guide.markdown#node_js-extras> "Heading title")
            [Formatted heading](notes/Setup%20Guide.markdown#a-linked-label--code_tag)
            [Custom](notes/Setup%20Guide.markdown#custom-anchor)
            [Markdown lines](notes/Setup%20Guide.markdown?plain=1#L1-L2)
            [GitHub line range](/assets/file.txt#L1-L2)
            [Directory readme](/docs/adr/#architecture-decision-records)
            [![Image](/assets/map.svg)](/assets/?query=value)
            ![Diagram](assets/diagram\(draft\).svg)
            [External](https://no-network.example.invalid/page#anchor)
            [Email](mailto:contact@example.invalid)
            """,
        )
        self.assert_passes(cwd="notes")

    def test_resolves_reference_forms_and_checks_unused_definitions(self):
        self.write(
            "README.md",
            """
            # Overview

            [Full][a   link], [A LINK][], [a link], ![Image][image], and [bracketed prose].
            Footnote marker [^note] and an [empty destination].

            [A liNK]:
              <docs/adr/0001-first.md#0001-first-decision> 'ADR'
            [image]: ./README.md#overview
            [empty destination]: <>
            [^note]: A footnote may contain ordinary prose.
            """,
        )
        self.assert_passes()
        with (self.repo / "README.md").open("a", encoding="utf-8") as file:
            file.write("\n[unused]: nope.md\n[Other][No definition]\n")
        self.assert_fails_with(
            "README.md:12: missing link target 'nope.md'",
            "README.md:13: undefined link reference [No definition]",
        )

    def test_reports_missing_path_anchor_and_invalid_source_line_range(self):
        self.write("assets/Exact.txt", "first\nsecond\n")
        self.git("add", "assets/Exact.txt")
        self.write(
            "README.md",
            """
            # Overview
            [Moved](missing.md)
            [Old heading](docs/adr/README.md#removed-heading)
            [Wrong case](assets/exact.txt)
            [Out of bounds](assets/Exact.txt#L2-L8)
            [Parent](../outside.md)
            """,
        )
        self.assert_fails_with(
            "README.md:2: missing link target 'missing.md'",
            "README.md:3: missing anchor in 'docs/adr/README.md#removed-heading'",
            "README.md:4: missing link target 'assets/exact.txt'",
            "README.md:5: missing line anchor in 'assets/Exact.txt#L2-L8'",
            "README.md:6: missing link target '../outside.md'",
        )
        (self.repo / "assets/Exact.txt").unlink()
        self.assert_fails_with("README.md:5: missing link target 'assets/Exact.txt#L2-L8'")

    def test_ignores_code_comments_and_local_git_ignored_files(self):
        self.write(".gitignore", ".session-logs/\ncache/\n")
        self.write("cache/report.md", "[Local output](broken.md)\n")
        self.write(".session-logs/chat.md", "[Local transcript](broken.md)\n")
        self.write(
            "README.md",
            r"""
            # Real heading

            `[Inline code](missing.md)` and \[escaped bracket](missing.md).

            ````markdown
            # Fenced heading
            ```
            [Still fenced](missing.md)
            ````

                [Indented code](missing.md)

            > ~~~md
            > [Quoted fenced code](missing.md)
            > ~~~

            - ```md
              [List fenced code](missing.md)
              ```

            <!--
            [Comment](missing.md)
            ## Comment heading
            -->

            [Real anchor](#real-heading).
            """,
        )
        self.assert_passes()
        with (self.repo / "README.md").open("a", encoding="utf-8") as file:
            file.write("\n[Code heading](#fenced-heading)\n[Comment heading](#comment-heading)\n")
        self.assert_fails_with("missing anchor in '#fenced-heading'", "missing anchor in '#comment-heading'")

    def test_reports_adr_number_gap_duplicate_missing_mention_and_index_drift(self):
        self.write_adr("0001-duplicate", "Duplicate decision")
        self.write_adr("0003-third", "Third decision")
        self.write("docs/adr/README.md", INDEX_HEADER + FIRST_ROW.replace("Accepted", "Proposed"))
        self.write("CONTRIBUTING.md", "# Notes\n\nSee `0002-old-name.md` for the decision.\n")
        self.assert_fails_with(
            "duplicate ADR number 0001",
            "contiguous starting at 0001 (missing 0002)",
            "missing index row for 0001-duplicate.md",
            "missing index row for 0003-third.md",
            "index metadata does not match 0001-first.md",
            "CONTRIBUTING.md:3: unknown ADR filename '0002-old-name.md'",
        )

    def test_requires_index_row_for_superseded_decision_to_link_to_successor(self):
        self.write_adr("0002-second", "Second decision", supersedes="- **Supersedes** [0001](0001-first.md)\n")
        second_row = "| 0002 | [Second decision](0002-second.md) | Accepted | 2026-12-07 | — |\n"
        self.write("docs/adr/README.md", INDEX_HEADER + FIRST_ROW + second_row)
        self.assert_fails_with("Supersedes link does not match the previous ADR's index row")
        self.write("docs/adr/README.md", INDEX_HEADER + FIRST_ROW.replace("—", "[0002](0002-second.md)") + second_row)
        self.assert_passes()

    def test_requires_successor_to_link_back_to_the_superseded_decision(self):
        self.write_adr("0002-second", "Second decision")
        second_row = "| 0002 | [Second decision](0002-second.md) | Accepted | 2026-12-07 | — |\n"
        self.write("docs/adr/README.md", INDEX_HEADER + FIRST_ROW.replace("—", "[0002](0002-second.md)") + second_row)
        self.assert_fails_with("Superseded by does not match 0002-second.md's Supersedes link")
        self.write_adr("0002-second", "Second decision", supersedes="- **Supersedes** [0001](0001-first.md)\n")
        self.assert_passes()

    def test_checks_nonignored_untracked_markdown_and_tracked_ignored_markdown(self):
        self.write(".gitignore", "ignored/\n")
        self.write("ignored/tracked.md", "[Checked](missing.md)")
        self.git("add", "-f", "ignored/tracked.md")
        self.write(".github/issue/notes.md", "[Checked](missing.md)")
        self.assert_fails_with(
            ".github/issue/notes.md:1: missing link target 'missing.md'",
            "ignored/tracked.md:1: missing link target 'missing.md'",
        )

    def test_comments_and_fences_do_not_hide_later_links(self):
        self.write(
            "README.md",
            """
            # Overview

            <!--
            ```
            -->

            ```html
            <!--
            ```

            [Still checked](missing.md)
            """,
        )
        self.assert_fails_with("README.md:11: missing link target 'missing.md'")

    def test_ignores_links_in_reference_titles_on_a_continuation_line(self):
        self.write(
            "README.md",
            """
            # Overview

            [Full][reference].

            [reference]: ./README.md#overview
              "A literal example [link](missing.md)"
            """,
        )
        self.assert_passes()


if __name__ == "__main__":
    unittest.main()
