const authentication = (() => {
    const { clientId, redirectUri, scopes, origin = "https://gitlab.com" } = authenticationOptions;
    const scope = Array.isArray(scopes) ? scopes.join(" ") : scopes;
    const exchangeGitLabToken = async parameters => {
        const requestedAt = Date.now();
        return oauthToken(await oauthRequest(`${origin}/oauth/token`, {
            method: "POST", body: new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, ...parameters }),
        }), requestedAt, { requireExpiry: true, requireRefreshToken: true });
    };
    return createOAuthBrowser({
        name: "GitLab", key: "emp.gitlab", clientId, redirectUri,
        config: JSON.stringify([origin, clientId, redirectUri, scope]),
        authorize({ state, challenge }) {
            const provider = new URL(origin);
            if (provider.protocol !== "https:" || provider.username || provider.password ||
                provider.pathname !== "/" || provider.search || provider.hash || /[/?#]$/.test(origin)) {
                throw new Error("Configure a GitLab HTTPS origin without a path or trailing slash.");
            }
            const url = new URL(`${origin}/oauth/authorize`);
            url.search = new URLSearchParams({
                client_id: clientId, redirect_uri: redirectUri, response_type: "code", state, scope,
                code_challenge: challenge, code_challenge_method: "S256",
            });
            return url.href;
        },
        exchange: ({ code, verifier }) => exchangeGitLabToken({ grant_type: "authorization_code", code, code_verifier: verifier }),
        async refresh(refreshToken) {
            try {
                return await exchangeGitLabToken({ grant_type: "refresh_token", refresh_token: refreshToken });
            } catch (error) {
                // Only token-endpoint rejection establishes an invalid refresh grant.
                if (error.status === 400 || error.status === 401) error.invalidGrant = true;
                throw error;
            }
        },
        async profile(accessToken) {
            const value = await oauthRequest(`${origin}/api/v4/user`, { headers: { Authorization: `Bearer ${accessToken}` } });
            const name = typeof value?.name === "string" && value.name.trim() ? value.name : value?.username;
            if (!Number.isSafeInteger(value?.id) || value.id < 1 ||
                typeof value.username !== "string" || !value.username.trim() || typeof name !== "string" || !name.trim()) {
                throw new Error("GitLab returned an invalid profile.");
            }
            return { id: String(value.id), name: name.trim() };
        },
    });
})();
