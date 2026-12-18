const authentication = (() => {
    const { clientId, redirectUri, exchangeUrl, scopes } = authenticationOptions;
    const scope = Array.isArray(scopes) ? scopes.join(" ") : scopes;
    return createOAuthBrowser({
        name: "GitHub", key: "emp.github", clientId, redirectUri,
        config: JSON.stringify([clientId, redirectUri, exchangeUrl, scope]),
        authorize({ state, challenge }) {
            const url = new URL("https://github.com/login/oauth/authorize");
            url.search = new URLSearchParams({
                client_id: clientId, redirect_uri: redirectUri, state, scope,
                code_challenge: challenge, code_challenge_method: "S256",
            });
            return url.href;
        },
        async exchange({ code, verifier }) {
            const requestedAt = Date.now();
            return oauthToken(await oauthRequest(exchangeUrl, {
                method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ code, codeVerifier: verifier }),
            }), requestedAt);
        },
        async profile(accessToken) {
            const value = await oauthRequest("https://api.github.com/user", {
                headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${accessToken}`, "X-GitHub-Api-Version": "2022-11-28" },
            });
            const name = typeof value?.name === "string" && value.name.trim() ? value.name : value?.login;
            if (!Number.isSafeInteger(value?.id) || value.id < 1 ||
                typeof value.login !== "string" || !value.login.trim() || typeof name !== "string" || !name.trim()) {
                throw new Error("GitHub returned an invalid profile.");
            }
            return { id: String(value.id), name: name.trim() };
        },
    });
})();
