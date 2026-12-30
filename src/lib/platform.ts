/** The browser runs on the same computer as the server, so its system is the server's too. */
const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;

export const os: "mac" | "windows" | "linux" = /Mac/.test(ua)
  ? "mac"
  : /Win/.test(ua)
    ? "windows"
    : "linux";

/** Quick Look previews are only available on macOS. */
export const hasQuickLook = os === "mac";

/** What the system's file manager is called, for "Show in …" buttons. */
export const fileManager = os === "mac" ? "Finder" : os === "windows" ? "File Explorer" : "Files";

/** The computer this runs on, for messages such as "fonts installed on this Mac". */
export const thisComputer = os === "mac" ? "this Mac" : "this computer";
