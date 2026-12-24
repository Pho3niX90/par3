import { T, Var, useGT } from "gt-react";
import { useState, useId } from "react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthFilesystemWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  buildProposedPlanMarkdownFilename,
  downloadPlanAsTextFile,
  normalizePlanMarkdownForExport,
} from "../../proposedPlan";
import { EllipsisIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { projectEnvironment } from "~/state/projects";
import { namedClipboardTarget, useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useAtomCommand } from "~/state/use-atom-command";
import { readEnvironmentScope, useEnvironmentScope } from "~/state/session";

export function PlanExportActions({
  planMarkdown,
  environmentId,
  workspaceRoot,
}: {
  planMarkdown: string;
  environmentId: EnvironmentId;
  workspaceRoot: string | undefined;
}) {
  const gt = useGT();
  const canWriteFiles = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
  const [savePath, setSavePath] = useState("");
  const [isSavingToWorkspace, setIsSavingToWorkspace] = useState(false);
  const writeProjectFile = useAtomCommand(projectEnvironment.writeFile, {
    reportFailure: false,
  });
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: namedClipboardTarget("plan"),
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not copy plan`,
          description:
            error instanceof Error ? error.message : gt`An error occurred while copying.`,
        }),
      );
    },
  });
  const savePathInputId = useId();
  const downloadFilename = buildProposedPlanMarkdownFilename(planMarkdown);
  const saveContents = normalizePlanMarkdownForExport(planMarkdown);
  const handleDownload = () => {
    downloadPlanAsTextFile(downloadFilename, saveContents);
  };

  const handleCopyPlan = () => {
    copyToClipboard(saveContents);
  };

  const openSaveDialog = () => {
    if (!canWriteFiles) return;
    if (!workspaceRoot) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Workspace path is unavailable`,
          description: gt`This thread does not have a workspace path to save into.`,
        }),
      );
      return;
    }
    setSavePath((existing) => (existing.length > 0 ? existing : downloadFilename));
    setIsSaveDialogOpen(true);
  };

  const handleSaveToWorkspace = () => {
    const relativePath = savePath.trim();
    if (!workspaceRoot || !readEnvironmentScope(environmentId, AuthFilesystemWriteScope)) {
      return;
    }
    if (!relativePath) {
      toastManager.add({
        type: "warning",
        title: gt`Enter a workspace path`,
      });
      return;
    }

    setIsSavingToWorkspace(true);
    void (async () => {
      const result = await writeProjectFile({
        environmentId,
        input: {
          cwd: workspaceRoot,
          relativePath,
          contents: saveContents,
        },
      });
      setIsSavingToWorkspace(false);
      if (result._tag === "Success") {
        setIsSaveDialogOpen(false);
        toastManager.add({
          type: "success",
          title: gt`Plan saved to workspace`,
          description: result.value.relativePath,
        });
        return;
      }
      if (!isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not save plan`,
            description:
              error instanceof Error ? error.message : gt`An error occurred while saving.`,
          }),
        );
      }
    })();
  };

  return (
    <>
      <Menu>
        <MenuTrigger
          render={<Button aria-label={gt`Plan actions`} size="icon-xs" variant="outline" />}
        >
          <EllipsisIcon aria-hidden="true" className="size-4" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={handleCopyPlan}>
            {isCopied ? gt`Copied!` : gt`Copy to clipboard`}
          </MenuItem>
          <MenuItem onClick={handleDownload}>
            <T>Download as markdown</T>
          </MenuItem>
          <MenuItem
            onClick={openSaveDialog}
            disabled={!canWriteFiles || !workspaceRoot || isSavingToWorkspace}
          >
            <T>Save to workspace</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Dialog
        open={isSaveDialogOpen}
        onOpenChange={(open) => {
          if (!isSavingToWorkspace) {
            setIsSaveDialogOpen(open);
          }
        }}
      >
        <DialogPopup className="max-w-xl">
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              if (canWriteFiles && !isSavingToWorkspace) void handleSaveToWorkspace();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                <T>Save plan to workspace</T>
              </DialogTitle>
              <DialogDescription>
                <T>
                  Enter a path relative to{" "}
                  <code>
                    <Var>{workspaceRoot ?? gt`the workspace`}</Var>
                  </code>
                  .
                </T>
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <label htmlFor={savePathInputId} className="grid gap-1.5">
                <span className="text-xs font-medium text-foreground">
                  <T>Workspace path</T>
                </span>
                <Input
                  id={savePathInputId}
                  dir="ltr"
                  value={savePath}
                  onChange={(event) => setSavePath(event.target.value)}
                  placeholder={downloadFilename}
                  spellCheck={false}
                  disabled={isSavingToWorkspace}
                />
              </label>
            </DialogPanel>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSaveDialogOpen(false)}
                disabled={isSavingToWorkspace}
              >
                <T>Cancel</T>
              </Button>
              <Button type="submit" size="sm" disabled={!canWriteFiles || isSavingToWorkspace}>
                {isSavingToWorkspace ? gt`Saving...` : gt`Save`}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}
