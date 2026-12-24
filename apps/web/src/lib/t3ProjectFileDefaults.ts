import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { type T3ProjectFile, PROJECT_FILE_NAMES } from "@t3tools/contracts/t3ProjectFile";
import { parseT3ProjectFile } from "@t3tools/shared/t3ProjectFile";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
  getProjectFileQueryAtom,
  resolveProjectFileQueryData,
} from "~/components/files/projectFilesQueryState";
import { appAtomRegistry } from "~/rpc/atomRegistry";

function toT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  fileName: string,
  result: ProjectReadFileResult | null,
): T3ProjectFile | null | "missing" {
  const data = resolveProjectFileQueryData(environmentId, workspaceRoot, fileName, result);
  if (data === null || data.exists === false) return "missing";
  return data.truncated ? null : parseT3ProjectFile(data.contents);
}

// Matches the destination read bound used when a draft changes project or machine.
const REFRESH_WAIT_MS = 5_000;

export async function readT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  signal?: AbortSignal,
): Promise<T3ProjectFile | null> {
  for (const fileName of PROJECT_FILE_NAMES) {
    const query = getProjectFileQueryAtom(environmentId, workspaceRoot, fileName);
    const current = appAtomRegistry.get(query);
    // A refresh that fails, or stalls on a reconnecting host, keeps the last file read.
    const lastRead = Option.getOrNull(AsyncResult.value(current));
    const refreshWait = AbortSignal.timeout(REFRESH_WAIT_MS);
    const result = await executeAtomQuery(appAtomRegistry, query, {
      // A cached failure settles before revalidation-on-mount can retry it.
      refresh: AsyncResult.isFailure(current) && !current.waiting,
      reportDefect: false,
      reportFailure: false,
      signal:
        lastRead === null
          ? signal
          : AbortSignal.any(signal ? [signal, refreshWait] : [refreshWait]),
    });
    const parsed = toT3ProjectFile(
      environmentId,
      workspaceRoot,
      fileName,
      result._tag === "Success" ? result.value : lastRead,
    );
    if (parsed === "missing") continue;
    return parsed;
  }
  return null;
}

/** The project's settled par3.json/t3.json, or `undefined` while none has loaded or a refresh is in flight. */
export function peekT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): T3ProjectFile | null | undefined {
  for (const fileName of PROJECT_FILE_NAMES) {
    const result = appAtomRegistry.get(
      getProjectFileQueryAtom(environmentId, workspaceRoot, fileName),
    );
    if (!AsyncResult.isSuccess(result) || result.waiting) return undefined;
    const parsed = toT3ProjectFile(environmentId, workspaceRoot, fileName, result.value);
    if (parsed !== "missing") return parsed;
  }
  return null;
}
