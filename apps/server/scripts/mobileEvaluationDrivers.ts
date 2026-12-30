// Only the scripted mobile harness opts into this source-only condition. The
// application and standalone CLI bundle the normal driver list at build time.
import { FxDriver, type FxDriverEnv } from "@t3tools/provider-fx/server";
import type { AnyProviderDriver } from "@t3tools/provider-core/server/driver";

export type BuiltInDriversEnv = FxDriverEnv;
export const BUILT_IN_DRIVERS: ReadonlyArray<AnyProviderDriver<BuiltInDriversEnv>> = [FxDriver];
