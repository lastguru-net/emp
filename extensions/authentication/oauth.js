import { readFileSync } from "node:fs";

// Only the selected provider and these provider-neutral sources enter the bundle.
export const renderOAuthBrowser = (options, providerSource) =>
    ["./oauth-transaction.js", "./oauth-browser.js"].map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n") +
    `\nconst authenticationOptions = ${JSON.stringify(options)};\n${readFileSync(providerSource, "utf8")}`;
