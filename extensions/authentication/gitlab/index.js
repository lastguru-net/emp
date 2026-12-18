import { renderOAuthBrowser } from "../oauth.js";

export const defaultScopes = "api";

export default {
    browser(options, siteUrl) {
        options = {
            ...options,
            scopes: options.scopes === undefined ? defaultScopes : options.scopes,
            redirectUri: new URL(siteUrl).href,
        };
        return renderOAuthBrowser(options, new URL("./browser.js", import.meta.url));
    },
};
