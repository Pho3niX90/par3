import { ProjectId, workspaceRepositoryIdentity } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { sourceControlDefinitions } from "../sourceControl/sourceControlDefinitions.ts";
import { pullRequestSyncKey } from "./pullRequestSyncKey.ts";

describe("pullRequestSyncKey", () => {
  const reference = { projectId: ProjectId.make("project"), repository: "web", number: 7 };
  it("gives a multi-repository folder no repository or host of its own", () => {
    const identity = workspaceRepositoryIdentity({
      rootPath: "/work/acme",
      members: [
        { path: "web", canonicalKey: "github.com/acme/web", remoteUrl: "git@github.com:acme/web" },
      ],
    });
    expect(sourceControlDefinitions.repositorySelector(identity)).toBeNull();
    expect(pullRequestSyncKey({ ...reference, repository: "acme/web" }, identity)).toBeNull();
  });
  it("normalizes complete hosted aliases without requiring a checkout", () => {
    expect(
      pullRequestSyncKey({
        ...reference,
        host: "org.visualstudio.com",
        repository: "project/_git/web",
      }),
    ).toEqual({ host: "dev.azure.com", repository: "org/project/_git/web", number: 7 });
    expect(
      pullRequestSyncKey({ ...reference, host: "github.com", repository: "acme/web" }),
    ).toEqual({ host: "github.com", repository: "acme/web", number: 7 });
    expect(pullRequestSyncKey(reference)).toBeNull();
  });
});
