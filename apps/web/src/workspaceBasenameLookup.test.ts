import { describe, expect, it } from "vite-plus/test";

import {
  agentWorkingDirectories,
  findAgentDirectoryMatch,
  pickProjectLinkMatch,
  pickWorkspaceBasenameMatch,
  workspaceFileLookup,
} from "@t3tools/client-runtime/workspace-basename-lookup";

describe("workspaceFileLookup", () => {
  const cwd = "C:\\Projects\\jvn-group-products";
  const entries = [
    { path: "bikeconnectors/legal/BC-04-motorcycle-rental-agreement.md", kind: "file" as const },
    { path: "bikeconnectors/legal", kind: "directory" as const },
    { path: "bikeconnectors/website/lib/site.ts", kind: "file" as const },
    { path: "jvn-food-group/website/lib/site.ts", kind: "file" as const },
  ];

  // An agent that `cd`ed into a subfolder names files relative to its shell, not the project.
  it("finds a path written relative to a subfolder", () => {
    const lookup = workspaceFileLookup("legal/BC-04-motorcycle-rental-agreement.md", cwd);
    expect(lookup?.pick(entries)).toBe("bikeconnectors/legal/BC-04-motorcycle-rental-agreement.md");
  });

  it("matches whole path segments, ignoring case on Windows", () => {
    expect(
      workspaceFileLookup("Legal/bc-04-motorcycle-rental-agreement.md", cwd)?.pick(entries),
    ).toBe("bikeconnectors/legal/BC-04-motorcycle-rental-agreement.md");
    expect(
      workspaceFileLookup("gal/BC-04-motorcycle-rental-agreement.md", cwd)?.pick(entries),
    ).toBeNull();
    expect(
      workspaceFileLookup("legal/bc-04-motorcycle-rental-agreement.md", "/srv/jvn")?.pick(entries),
    ).toBeNull();
  });

  it("refuses to guess between subfolders", () => {
    expect(workspaceFileLookup("website/lib/site.ts", cwd)?.pick(entries)).toBeNull();
  });

  it("does not look up paths that step outside the written location", () => {
    expect(workspaceFileLookup("../legal/BC-04-motorcycle-rental-agreement.md", cwd)).toBeNull();
    expect(workspaceFileLookup("./legal/BC-04-motorcycle-rental-agreement.md", cwd)).toBeNull();
    expect(workspaceFileLookup("C:\\Projects\\legal\\BC-04.md", cwd)).toBeNull();
  });

  it("strips a repeated project folder before matching", () => {
    expect(
      workspaceFileLookup("jvn-group-products/bikeconnectors/website/lib/site.ts", cwd)?.pick(
        entries,
      ),
    ).toBe("bikeconnectors/website/lib/site.ts");
  });
});

describe("pickWorkspaceBasenameMatch", () => {
  const entries = [
    { path: "apps/web/src/components/ChatView.test.tsx", kind: "file" as const },
    { path: "apps/web/src/components/ChatView.tsx", kind: "file" as const },
  ];

  it("takes the first exact filename match, not the closest fuzzy one", () => {
    expect(pickWorkspaceBasenameMatch("ChatView.tsx", entries)).toBe(
      "apps/web/src/components/ChatView.tsx",
    );
  });

  // regression: #6297 a bare filename resolves to a file, never a same-named directory
  it("ignores directories", () => {
    expect(
      pickWorkspaceBasenameMatch("components", [
        { path: "apps/web/src/components", kind: "directory" },
        { path: "apps/web/src/components/components", kind: "file" },
      ]),
    ).toBe("apps/web/src/components/components");
  });

  it("prefers the exactly-cased file over a case-only twin", () => {
    expect(
      pickWorkspaceBasenameMatch("foo.ts", [
        { path: "src/Foo.ts", kind: "file" },
        { path: "src/foo.ts", kind: "file" },
      ]),
    ).toBe("src/foo.ts");
  });

  it("falls back to case-insensitive when only the casing differs", () => {
    expect(pickWorkspaceBasenameMatch("chatview.tsx", entries)).toBe(
      "apps/web/src/components/ChatView.tsx",
    );
  });

  it("returns null when the case-insensitive fallback is ambiguous", () => {
    expect(
      pickWorkspaceBasenameMatch("FOO.ts", [
        { path: "src/Foo.ts", kind: "file" },
        { path: "src/foo.ts", kind: "file" },
      ]),
    ).toBeNull();
  });
});

describe("chat file links an agent shortened", () => {
  const cwd = "/home/user/acme";
  const entries = [
    { path: "packages/server/src/cloud/http.ts", kind: "file" as const },
    { path: "packages/server/src/cloud", kind: "directory" as const },
    { path: "packages/web/src/api/http.ts", kind: "file" as const },
    { path: "packages/server/src/index.ts", kind: "file" as const },
    { path: "packages/web/src/index.ts", kind: "file" as const },
  ];

  it("searches for package-relative paths and repeated prefixes, not exact ones", () => {
    expect(workspaceFileLookup("cloud/http.ts", cwd)?.query).toBe("cloud/http.ts");
    expect(workspaceFileLookup("acme/packages/web/src/index.ts", cwd)?.query).toBe(
      "packages/web/src/index.ts",
    );
    expect(workspaceFileLookup("./cloud/http.ts", cwd)).toBeNull();
    expect(workspaceFileLookup("~/acme/src/config.ts", cwd)).toBeNull();
    expect(workspaceFileLookup("packages/server/", cwd)).toBeNull();
  });

  it("opens the one file a package-relative path is the suffix of", () => {
    expect(workspaceFileLookup("cloud/http.ts", cwd)?.pick(entries)).toBe(
      "packages/server/src/cloud/http.ts",
    );
    expect(workspaceFileLookup("acme/packages/web/src/index.ts", cwd)?.pick(entries)).toBe(
      "packages/web/src/index.ts",
    );
  });

  it("opens nothing when the suffix names several files or splits a segment", () => {
    expect(workspaceFileLookup("src/index.ts", cwd)?.pick(entries)).toBeNull();
    expect(workspaceFileLookup("ud/http.ts", cwd)?.pick(entries)).toBeNull();
  });
});

describe("chat file links into another project", () => {
  const appB = {
    root: "/home/user/app-b",
    entries: [{ path: "src/api/rules/categories.ts", kind: "file" as const }],
  };

  // regression: #10553 a path the agent cited inside another registered project
  it("resolves to the absolute path in the one project that has the file", () => {
    expect(
      pickProjectLinkMatch("rules/categories.ts", [
        { root: "/home/user/app-c", entries: [] },
        appB,
      ]),
    ).toBe("/home/user/app-b/src/api/rules/categories.ts");
  });

  it.each([
    {
      outer: "/home/user/reports",
      inner: "/home/user/reports/docs",
      found: "/home/user/reports/docs/handoff.txt",
    },
    { outer: "C:\\Reports", inner: "C:/Reports/docs/", found: "C:\\Reports\\docs\\handoff.txt" },
  ])("resolves one file that a project nested in $outer also lists", ({ outer, inner, found }) => {
    expect(
      pickProjectLinkMatch("handoff.txt", [
        { root: outer, entries: [{ path: "docs/handoff.txt", kind: "file" }] },
        { root: inner, entries: [{ path: "handoff.txt", kind: "file" }] },
      ]),
    ).toBe(found);
  });

  it("opens nothing when several projects have the file", () => {
    expect(
      pickProjectLinkMatch("rules/categories.ts", [appB, { ...appB, root: "/home/user/app-c" }]),
    ).toBeNull();
  });

  it("opens nothing when a project left ambiguous by case also has the name", () => {
    expect(
      pickProjectLinkMatch("handoff.txt", [
        { root: "/reports", entries: [{ path: "notes/HANDOFF.txt", kind: "file" }] },
        {
          root: "/support",
          entries: [
            { path: "current/Handoff.txt", kind: "file" },
            { path: "archive/HANDOFF.txt", kind: "file" },
          ],
        },
      ]),
    ).toBeNull();
  });

  it("opens nothing when overlapping projects also list a second suffix match", () => {
    expect(
      pickProjectLinkMatch("docs/handoff.txt", [
        {
          root: "/home/user/reports",
          entries: [
            { path: "quarter/docs/handoff.txt", kind: "file" },
            { path: "archive/docs/handoff.txt", kind: "file" },
          ],
        },
        {
          root: "/home/user/reports/quarter",
          entries: [{ path: "docs/handoff.txt", kind: "file" }],
        },
        {
          root: "/home/user/reports/quarter/docs",
          entries: [{ path: "handoff.txt", kind: "file" }],
        },
      ]),
    ).toBeNull();
  });

  it.each([
    { cited: "handoff.txt", other: "archive/handoff.txt" },
    { cited: "HANDOFF.txt", other: "archive/Handoff.txt" },
  ])("opens nothing when overlapping projects also list $other", ({ cited, other }) => {
    expect(
      pickProjectLinkMatch("handoff.txt", [
        {
          root: "/home/user/reports",
          entries: [
            { path: `team/docs/${cited}`, kind: "file" },
            { path: other, kind: "file" },
          ],
        },
        { root: "/home/user/reports/team", entries: [{ path: `docs/${cited}`, kind: "file" }] },
        { root: "/home/user/reports/team/docs", entries: [{ path: cited, kind: "file" }] },
      ]),
    ).toBeNull();
  });
});

// regression: #35337 a path the agent cited inside a checkout no project is rooted at
describe("agentWorkingDirectories", () => {
  const directories = (...commands: ReadonlyArray<string>) =>
    agentWorkingDirectories(
      [...commands, "the reply", "cd /work/later"].map((input, index) => ({
        sourceThreadId: "thread",
        sourceItemId: `item-${index}`,
        item: { type: "command_execution", input },
      })),
      { sourceThreadId: "thread", sourceItemId: `item-${commands.length}` },
    );

  it("lists the folders commands above the reply changed into, the latest first", () => {
    expect(
      directories(
        "cd /work/repo-c && cd /work/repo-b && git diff",
        "git status",
        `/bin/zsh -lc "cd '/work/my repo'; ls"`,
        "cd -P /work/repo-a # not this; cd /work/commented",
        'cat <<< "text"; cd /work/repo-c\npwd',
      ),
    ).toEqual(["/work/repo-c", "/work/repo-a", "/work/my repo", "/work/repo-b"]);
  });

  it("skips operands only the shell can resolve and words that are not the command", () => {
    expect(
      directories(
        "cd docs && cd ../other && cd ~/repo && cd $ROOT/x && cd /work/*/src",
        "abcd /work/a; echo cd /work/b; git -C /work/c status; cd /work/d",
        `echo "cd /work/g"; echo 'x; cd /work/h' && grep -c "cd /work/i" notes`,
        "echo bash -c 'cd /work/j'; cd -",
        `sh "cd /work/l"`,
        "cat <<EOF > notes\ncd /work/k\nEOF",
        "cat <<<text; cat <<-EOF\n\tcd /work/m\n\tEOF",
        "cd /work/e\\ f && cd `pwd`/x",
      ),
    ).toEqual(["/work/d"]);
  });

  it("reads cd through every sh-family wrapper an agent runs", () => {
    expect(
      directories(
        `bash -c -- "cd /work/a"`,
        `bash -Ec 'cd /work/b'`,
        `ksh -c 'cd /work/c'`,
        `/bin/ash -c "cd /work/d"`,
        `mksh -c 'cd /work/e'`,
      ),
    ).toEqual(["/work/e", "/work/d", "/work/c", "/work/b", "/work/a"]);
  });

  it("leaves network shares out of the search roots", () => {
    expect(
      directories(
        "cd //files.example/share",
        String.raw`cd '\\files.example\share'; cd C:\work\repo`,
      ),
    ).toEqual([String.raw`C:\work\repo`]);
  });
});

// regression: #35337 a bare file name the agent cited from a subfolder of an unregistered checkout
describe("findAgentDirectoryMatch", () => {
  const search = (found: Record<string, ReadonlyArray<string>>) => (root: string) =>
    Promise.resolve({
      root,
      entries: (found[root] ?? []).map((path) => ({ path, kind: "file" as const })),
    });

  it("opens the one file of that name in the latest folder the agent worked in", async () => {
    expect(
      await findAgentDirectoryMatch(
        "config.test.yaml",
        ["/work/repo-b/server", "/work/repo-b", "/work/repo-c"],
        search({
          "/work/repo-b/server": ["config.test.yaml"],
          "/work/repo-b": ["server/config.test.yaml"],
          "/work/repo-c": ["config.test.yaml"],
        }),
      ),
    ).toBe("/work/repo-b/server/config.test.yaml");
  });

  it("passes over a folder without the file, and opens nothing when none has it", async () => {
    const found = search({ "/work/repo-c": ["etc/config.test.yaml"] });
    expect(
      await findAgentDirectoryMatch("config.test.yaml", ["/work/repo-b", "/work/repo-c"], found),
    ).toBe("/work/repo-c/etc/config.test.yaml");
    expect(await findAgentDirectoryMatch("config.test.yaml", ["/work/repo-b"], found)).toBeNull();
  });
});
