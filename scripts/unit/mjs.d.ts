export {};

declare global {
  var __routeParams: Record<string, string | string[] | undefined> | undefined;
  var __canGoBack: boolean | undefined;
  var __colorScheme: "light" | "dark" | undefined;
  var __platformOS: string | undefined;
  var __safeAreaInsets:
    { top: number; right: number; bottom: number; left: number } | undefined;
  var __imageSize: { width: number; height: number } | "fail" | undefined;
  var __imageSizeDelay: boolean | undefined;
  var __imageSizePending: (() => void) | undefined;
  var __fileSizeNull: boolean | undefined;
  var __windowMetricsNull: boolean | undefined;
  var __windowMetricsMissing: boolean | undefined;
  var __publishedWindowMetrics:
    | {
        readonly insets: {
          readonly bottom?: number;
        };
      }
    | null
    | undefined;
  var __windowMetrics:
    { top: number; right: number; bottom: number; left: number } | undefined;
  var __documentPicker: (() => unknown) | undefined;
  var __imagePicker: (() => unknown) | undefined;
  var __imagePermission: (() => unknown) | undefined;
  var __asyncStorageFail: "get" | "set" | null | undefined;
}

declare module "*.mjs" {
  const value: unknown;
  export default value;
  export function resetAsyncStorage(): void;
  export function resetFileSystem(): void;
  export function resetRouter(): void;
  export function syncInitialWindowMetrics(): void;
  export function putFile(uri: string, bytes: Uint8Array | string): void;
  export function readFile(uri: string): Uint8Array | null;
  export function routerCalls(): unknown[];
  export function asyncStorageDump(): Record<string, string>;
  export function holdAsyncStorage(): void;
  export function releaseAsyncStorage(): void;
}
