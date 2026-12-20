declare global {
  var __asyncStorageFail: "get" | "set" | null | undefined;
}

declare module "*.mjs" {
  const value: unknown;
  export default value;
  export function resetAsyncStorage(): void;
  export function resetFileSystem(): void;
  export function resetRouter(): void;
  export function putFile(uri: string, bytes: Uint8Array | string): void;
  export function readFile(uri: string): Uint8Array | null;
  export function routerCalls(): unknown[];
  export function asyncStorageDump(): Record<string, string>;
  export function holdAsyncStorage(): void;
  export function releaseAsyncStorage(): void;
}
