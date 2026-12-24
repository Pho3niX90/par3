import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { mobilePreferencesAtom } from "../../state/preferences";
import { resolvePlanModeEnabled } from "../../state/plan-mode";

export function usePlanModeState(): { readonly enabled: boolean } {
  const preferences = useAtomValue(mobilePreferencesAtom);
  const loaded = AsyncResult.isSuccess(preferences);
  return {
    enabled: resolvePlanModeEnabled({
      loaded,
      preference: loaded ? preferences.value.composerPlanModeEnabled : undefined,
    }),
  };
}
