import { requireOptionalNativeModule } from 'expo'

/**
 * Safe access to EAS Observe (expo-observe).
 *
 * expo-observe calls `requireNativeModule` when it's first imported, which
 * throws if the native module isn't in the binary. That's the case in Expo Go
 * and in any build made before expo-observe was added. With
 * `runtimeVersion: { policy: 'sdkVersion' }`, an OTA update carrying this code
 * still reaches those older builds, and a top-level import would crash them
 * on launch. So the package is only required once both native modules are
 * confirmed present, and every call here does nothing otherwise and never
 * throws.
 */
let observeModule: any = null
try {
  if (
    requireOptionalNativeModule('ExpoObserve') &&
    requireOptionalNativeModule('ExpoAppMetrics')
  ) {
    observeModule = require('expo-observe')
  }
} catch (error) {
  console.log('expo-observe unavailable: ', error)
  observeModule = null
}

export const isObserveAvailable = () => !!observeModule

/** Report an error that was caught and handled (non-fatal). */
export const reportError = (error: unknown) => {
  try {
    observeModule?.Observe?.reportError(error)
  } catch {
    // Reporting must never turn a handled error into an unhandled one.
  }
}

/**
 * Record a named event. Use stable, lowercase, dot-separated names and never
 * put field data or personal details in attributes.
 */
export const logEvent = (
  name: string,
  attributes?: { [key: string]: string | number | boolean | null },
  severity: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal' = 'info'
) => {
  try {
    observeModule?.Observe?.logEvent(name, { attributes, severity })
  } catch {
    // Telemetry must never affect the app.
  }
}

/** Wrap the root component for startup metrics, if Observe is available. */
export const wrapObserveRoot = <T>(RootComponent: T): T => {
  try {
    return observeModule?.ObserveRoot?.wrap
      ? observeModule.ObserveRoot.wrap(RootComponent)
      : RootComponent
  } catch {
    return RootComponent
  }
}
