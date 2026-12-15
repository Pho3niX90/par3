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
      "/home/user/project",
    );

  it("lists the folders commands above the reply changed into, the latest first", () => {
    expect(
      directories(
        "cd /work/repo-c && cd /work/repo-b && git diff",
        "git status",
        `/bin/zsh -lc "cd '/work/my repo'; ls"`,
        'bash -ce "cd /work/repo-d && ls"',
        'sh -cl -- "cd /work/repo-e && ls"',
        'bash -- -ce "cd /work/ignored-after-dd"',
        'bash -co "cd /work/ignored-co"',
        "cd -P /work/repo-a # not this; cd /work/commented",
        'cat <<< "text"; cd /work/repo-c\npwd',
        "cd ~/repo-f:1-2 && cd '~/quoted' && cd ~other/repo",
      ),
    ).toEqual([
      "/home/user/repo-f:1-2",
      "/work/repo-c",
      "/work/repo-a",
      "/work/repo-e",
      "/work/repo-d",
      "/work/my repo",
      "/work/repo-b",
    ]);
  });

  it("reads cd ~ as the home folder, and cd ~\\folder only in a Windows workspace", () => {
    expect(directories("cd ~ && cd ~\\ignored")).toEqual(["/home/user"]);
    expect(
      agentWorkingDirectories(
        [
          {
            sourceThreadId: "t",
            sourceItemId: "a",
            item: { type: "command_execution", input: "cd ~; cd ~\\repo" },
          },
          { sourceThreadId: "t", sourceItemId: "b", item: { type: "agent_message" } },
        ],
        { sourceThreadId: "t", sourceItemId: "b" },
        "C:\\Users\\me\\project",
      ),
    ).toEqual(["C:\\Users\\me\\repo", "C:\\Users\\me"]);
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
});
