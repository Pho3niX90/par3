import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vite-plus/test";
import {
  proposedPlanOutline,
  proposedPlanTitle,
  splitProposedPlanSections,
  stripDisplayedPlanMarkdown,
} from "./proposedPlanText.ts";

describe("proposedPlanTitle", () => {
  it("reads the first markdown heading as the plan title", () => {
    expect(proposedPlanTitle("# Integrate RPC\n\nBody")).toBe("Integrate RPC");
  });

  it("returns null when the plan has no heading", () => {
    expect(proposedPlanTitle("- step 1")).toBeNull();
  });
});

describe("stripDisplayedPlanMarkdown", () => {
  it("drops the leading title heading from displayed plan markdown", () => {
    expect(stripDisplayedPlanMarkdown("# Integrate RPC\n\n## Summary\n\n- step 1\n")).toBe(
      "- step 1",
    );
  });

  it("preserves non-summary headings after dropping the title heading", () => {
    expect(stripDisplayedPlanMarkdown("# Integrate RPC\n\n## Scope\n\n- step 1\n")).toBe(
      "## Scope\n\n- step 1",
    );
  });
});

describe("splitProposedPlanSections", () => {
  it("ignores fenced headings and headings deeper than level three", () => {
    const markdown =
      "# Plan\n```md\n## Example\n````\n~~~~\n# Another example\n~~~~\n#### Detail\n## Work\nDo it";
    const sections = splitProposedPlanSections(markdown);
    expect(sections.map((section) => section.title)).toEqual(["Plan", "Work"]);
    expect(sections.map((section) => section.markdown).join("\n")).toBe(markdown);
  });
  it("gives duplicate headings stable distinct ids", () => {
    expect(proposedPlanOutline("## Work\nA\n## Work\nB")).toEqual([
      { id: "work-1", level: 2, title: "Work" },
      { id: "work-2", level: 2, title: "Work" },
    ]);
  });
  it("keeps a heading-free plan in one section", () => {
    expect(splitProposedPlanSections("Do this\nthen that")).toEqual([
      { id: "plan-1", title: "Plan", level: 0, markdown: "Do this\nthen that" },
    ]);
  });
});

it("keeps list and blockquote fences out of top-level plan sections", () => {
  const markdown =
    "# Plan\n\n- ```md\n  # Sample\n  ```\n\n> ```md\n> ## Quoted\n> ```\n\n## Work\nDo it";
  const sections = splitProposedPlanSections(markdown);
  expect(sections.map((section) => section.title)).toEqual(["Plan", "Work"]);
  expect(sections.map((section) => section.markdown).join("\n")).toBe(markdown);
});
it("does not split on headings in an unfenced list or blockquote", () => {
  expect(
    splitProposedPlanSections("# Plan\n- item\n  ## Nested\n\n> ## Quoted\n\n## Work").map(
      (section) => section.title,
    ),
  ).toEqual(["Plan", "Work"]);
});

it("ends a list fence before the immediately following top-level Work heading", () => {
  expect(
    splitProposedPlanSections("- ```md\n  # Sample\n  ```\n## Work").map(
      (section) => section.title,
    ),
  ).toEqual(["Plan", "Work"]);
});

it("takes the plan title from headings outside code", () => {
  for (const [open, inner, close] of [
    ["```bash", "~~~", "```"],
    ["~~~bash", "```", "~~~"],
    ["````bash", "```", "````"],
    ["```html", "<!--", "```"],
    ["```md", "```\u00a0", "``` \t"],
    ["```md\u2028", "example", "```"],
  ]) {
    const code = `${open}\n# Back up database\n${inner}\n# Still code\n${close}\n`;
    expect(proposedPlanTitle(`${code}\n## Real Plan Title\n`)).toBe("Real Plan Title");
  }
  expect(proposedPlanTitle("```bash\n# Back up database\n")).toBeNull();
  expect(proposedPlanTitle("\t# Back up database\n\n## Real Plan Title")).toBe("Real Plan Title");
});

it("takes the plan title from headings outside HTML comments", () => {
  for (const comment of ["<!--\n```ts\n-->", "<!--\n# Hidden title\n-->", "   <!-- # Hidden -->"]) {
    expect(proposedPlanTitle(`${comment}\n# Release plan`)).toBe("Release plan");
    expect(stripDisplayedPlanMarkdown(`${comment}\n# Release plan\n\n## Summary\n\nBody`)).toBe(
      "Body",
    );
  }
  expect(proposedPlanTitle("<!--\n# Hidden title\n# Release plan")).toBeNull();
  expect(stripDisplayedPlanMarkdown("<!--\n# Hidden title\n# Release plan")).toBe("");
});

it("keeps text on a comment's closing line while removing the plan title", () => {
  for (const [preamble, titleBlock, displayedPreamble = preamble] of [
    ["<!-- notes --> note", "# Release plan\n"],
    ["<!--\n# Hidden title\n--> note", "\n#\n# Release plan\n\n## Summary\n"],
    [
      "<!-- first --> note\n#\n<!-- second --> more",
      "# Release plan\n",
      "<!-- first --> note\n<!-- second --> more",
    ],
  ]) {
    const markdown = `${preamble}\n${titleBlock}\nBody`;
    expect(proposedPlanTitle(markdown)).toBe("Release plan");
    expect(stripDisplayedPlanMarkdown(markdown)).toBe(`${displayedPreamble}\n\nBody`);
  }
});

it("skips empty plan headings without reading into the next line", () => {
  for (const [heading, title] of [
    ["#   \r\n###\t\r\n## ###\r\n## Real Title", "Real Title"],
    ["## # #", "#"],
    ["## ###\t###", "###"],
  ]) {
    const markdown = `${heading}\r\n\r\n## Summary\r\n\r\nBody text`;
    expect(proposedPlanTitle(markdown)).toBe(title);
    expect(stripDisplayedPlanMarkdown(markdown)).toBe("Body text");
  }
});

it("keeps plan titles that contain a Unicode line separator", () => {
  for (const separator of ["\u2028", "\u2029"]) {
    const markdown = `# Rollout${separator}check\n\n## Deploy\n\nBody`;
    expect(proposedPlanTitle(markdown)).toBe(`Rollout${separator}check`);
    expect(stripDisplayedPlanMarkdown(markdown)).toBe("## Deploy\n\nBody");
  }
});

it("strips the displayed plan title and summary after leading blank lines", () => {
  const markdown = "\r\n# My Plan\r\n\r\n## Summary\r\n\r\nBody text";
  expect(proposedPlanTitle(markdown)).toBe("My Plan");
  expect(stripDisplayedPlanMarkdown(markdown)).toBe("Body text");
});

it("reads the plan title past a leading byte-order mark", () => {
  for (const markdown of [
    "\uFEFF# Rollout\n\nDeploy",
    "\uFEFF   # Rollout\r\n\r\n## Summary\r\n\r\nDeploy",
  ]) {
    expect(proposedPlanTitle(markdown)).toBe("Rollout");
    expect(stripDisplayedPlanMarkdown(markdown)).toBe("Deploy");
  }
  expect(proposedPlanTitle("\uFEFF    # Indented code")).toBeNull();
});

const parseDisplayedPlan = (markdown: string) =>
  unified().use(remarkParse).parse(stripDisplayedPlanMarkdown(markdown));

it("strips the summary after a title that follows a code example", () => {
  const code = "```sh\nnode x\n```";
  const markdown = `${code}\n\n# Release plan\n\n## Summary\n\nBody`;
  const body = parseDisplayedPlan(markdown);
  expect(body.children.filter((node) => node.type !== "definition")).toMatchObject([
    { type: "code", lang: "sh", value: "node x" },
    { type: "paragraph", children: [{ type: "text", value: "Body" }] },
  ]);
});

it("keeps trailing spaces on the last code line before the plan title", () => {
  const code = "Example:\r\n\r\n    value  \r\n\r\n# Rollout";
  expect(stripDisplayedPlanMarkdown(code)).toBe("Example:\n\n    value  ");
  expect(stripDisplayedPlanMarkdown(`${code}\r\n\r\nDeploy.`)).toBe(
    "Example:\n\n    value  \n\n[0]: <>\n\nDeploy.",
  );
});

it("keeps the ordered lists on either side of the plan title separate", () => {
  const markdown = "```sh\nnode x\n```\n\n1. Check staging\n\n# Release plan\n\n1. Deploy";
  const body = parseDisplayedPlan(markdown);
  const lists = body.children.filter((node) => node.type === "list");
  expect(lists.map((list) => [list.ordered, list.start, list.children.length])).toEqual([
    [true, 1, 1],
    [true, 1, 1],
  ]);
});

it("keeps headings inside list items and uses only the top-level heading as the title", () => {
  const list = "- Review the example\n\n  ```sh\n  node x\n  ```\n\n  ## Expected output";
  const markdown = `${list}\n\n# Release plan`;
  expect(proposedPlanTitle(markdown)).toBe("Release plan");
  expect(stripDisplayedPlanMarkdown(markdown)).toBe(list);
});

it("reads an underlined heading as the plan title", () => {
  for (const [markdown, title, body] of [
    ["Rollout\r\n=======\r\n\r\n# Deploy\r\n\r\nRun", "Rollout", "# Deploy\n\nRun"],
    ["Release\nplan\n---\n\n## Summary\n\nBody", "Release plan", "Body"],
  ] as const) {
    expect(proposedPlanTitle(markdown)).toBe(title);
    expect(stripDisplayedPlanMarkdown(markdown)).toBe(body);
  }
  expect(proposedPlanTitle("\u00a0\n\u00a0\n---\n\n# Real")).toBe("Real");
  expect(proposedPlanTitle("Run the checks.\n---\u00a0\n")).toBeNull();
});

it.each([
  ["# Release plan\r\n\r\n  sUmMaRy\r\n  ---\r\n\r\n# Deploy\r\n\r\nRun", "# Deploy\n\nRun"],
  ["Release plan\n============\n\nSummary\n=======", ""],
])("strips an underlined Summary immediately after the plan title in %j", (plan, body) => {
  expect(stripDisplayedPlanMarkdown(plan)).toBe(body);
});
