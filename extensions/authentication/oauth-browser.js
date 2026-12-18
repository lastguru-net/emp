// Provider-neutral HTTP and normalized token contracts.
const oauthRequest = async (url, options) => {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000), ...options });
    if (!response.ok) throw Object.assign(new Error("OAuth request failed."), { status: response.status });
    return response.json();
};
const oauthToken = (token, requestedAt, { requireExpiry = false, requireRefreshToken = false } = {}) => {
    const expiresAt = token?.expires_in === undefined && !requireExpiry ? null : requestedAt + token?.expires_in * 1000;
    if (typeof token?.access_token !== "string" || !token.access_token ||
        typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer" ||
        (expiresAt !== null && (!Number.isFinite(token.expires_in) || token.expires_in <= 0 ||
            !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())) ||
        (requireRefreshToken && (typeof token.refresh_token !== "string" || !token.refresh_token))) {
        throw new Error("Invalid OAuth token response.");
    }
    return { accessToken: token.access_token, expiresAt,
        ...(requireRefreshToken ? { refreshToken: token.refresh_token } : {}) };
};

// Protocol operations belong to the selected provider. Browser transaction,
// session/cache ownership and optional refresh coordination are shared.
const createOAuthBrowser = ({ name, key, clientId, redirectUri, config, pkce = true, requireExpiry = false, authorize, exchange, profile, refresh }) => {
    const pendingKey = key + ".pending", sessionKey = key + ".session", errorKey = key + ".error";
    let sessions = globalThis.localStorage;
    const transaction = createOAuthTransaction({ pendingKey, errorKey, redirectUri, config });
    const base64url = bytes => btoa(String.fromCharCode(...bytes))
        .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    let revision = 0;
    const read = value => {
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    };

    const validSession = session => session?.config === config && typeof session.accessToken === "string" && session.accessToken &&
        (refresh ? typeof session.refreshToken === "string" && session.refreshToken && Number.isFinite(session.expiresAt)
            : (!requireExpiry && session.expiresAt === null) || (Number.isFinite(session.expiresAt) && session.expiresAt > Date.now()));
    const credentials = stored => {
        const value = read(stored);
        if (!value || typeof value !== "object") return stored;
        const { user, ...session } = value;
        return JSON.stringify(Object.keys(session).sort().map(key => [key, session[key]]));
    };
    const matches = session => credentials(sessions.getItem(sessionKey)) ===
        credentials(typeof session === "string" || session === null ? session : JSON.stringify(session));
    // Preserve the pre-navigation session guard without copying credentials into the handoff.
    const fingerprint = async stored => base64url(new Uint8Array(await crypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(credentials(stored) ?? ""),
    )));
    const cacheUser = async (session, user, current = revision, isCurrent = () => current === revision) => {
        if (!session || !matches(session)) return;
        const stored = sessions.getItem(sessionKey);
        const value = read(stored);
        if (!value || typeof value !== "object") return;
        if (user) value.user = { id: user.id, name: user.name };
        else delete value.user;
        const next = JSON.stringify(value);
        if (next !== stored || (user && sessions !== globalThis.localStorage)) {
            return sessions.setItem(sessionKey, next, Boolean(user), () => isCurrent() && matches(session));
        }
    };

    const withSessionLock = action => refresh
        ? navigator.locks.request(sessions.refreshLock ?? sessionKey, { signal: AbortSignal.timeout(10000) }, action) : action();

    return {
        error: false,
        useSessionStorage(storage) { sessions = storage; },
        storageKey: sessionKey,
        cached() {
            const session = read(sessions.getItem(sessionKey));
            const user = session?.user;
            return validSession(session) && typeof user?.id === "string" && user.id &&
                typeof user.name === "string" && user.name.trim() ? { id: user.id, name: user.name } : null;
        },
        async signIn() {
            const current = ++revision;
            this.error = false;
            transaction.clear();
            const callback = new URL(redirectUri);
            if (!clientId || callback.origin !== location.origin || callback.protocol !== "https:" ||
                callback.username || callback.password || callback.search || callback.hash || !callback.pathname.endsWith("/")) {
                throw new Error(`Configure a ${name} clientId and an HTTPS homepage redirect URL on this site.`);
            }
            const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
            const verifier = pkce ? base64url(crypto.getRandomValues(new Uint8Array(32))) : undefined;
            await transaction.start({ state, ...(pkce ? { verifier } : {}) }, () => current === revision);
            const challenge = pkce ? base64url(new Uint8Array(await crypto.subtle.digest(
                "SHA-256", new TextEncoder().encode(verifier),
            ))) : undefined;
            if (current !== revision || !transaction.waiting(state)) return null;
            location.assign(authorize({ state, challenge }));
            return null;
        },

        async restore() {
            this.error = transaction.error();
            const callback = new URL(location.href);
            if (!transaction.recognizes(callback)) return restoreSession();
            const current = ++revision;
            // Capture before awaiting the shared claim: logout may happen in that wait.
            let previousSession = sessions.getItem(sessionKey);
            const flow = await transaction.claim(callback, () => current === revision);
            if (current !== revision) return null;
            if (!flow) return restoreSession();
            const { pending, query, returning, returnTo, navigate } = flow;
            const isCurrent = () => current === revision && transaction.active(pending);
            let handedOff = false, failed = false;
            try {
                if (!transaction.valid(flow) || (pkce && !/^[A-Za-z0-9_-]{43}$/.test(pending.verifier))) {
                    throw new Error(`Invalid or expired ${name} sign-in state. Please try again.`);
                }
                if (query.has("error")) throw new Error(`${name} sign-in was cancelled or denied.`);
                if (query.getAll("code").length !== 1 || !query.get("code")) throw new Error(`${name} authorization code is missing.`);
                if (navigate) {
                    // Rotating tokens can change while returning; stable credentials
                    // retain an exact fingerprint. Neither handoff copies tokens.
                    const guard = refresh ? { hadSession: Boolean(previousSession) }
                        : { sessionFingerprint: await fingerprint(previousSession) };
                    if (!isCurrent()) return null;
                    handedOff = await transaction.handoff(flow, guard, isCurrent);
                    return null;
                }
                if (returning && (refresh ? pending.hadSession && !previousSession
                    : pending.sessionFingerprint !== await fingerprint(previousSession))) return null;
                return await withSessionLock(async () => {
                    if (!isCurrent()) return null;
                    if (refresh) {
                        // Rotation before lock acquisition is not a competing login.
                        const sessionBeforeLock = previousSession;
                        previousSession = sessions.getItem(sessionKey);
                        if (sessionBeforeLock && !previousSession) return null;
                    } else if (!matches(previousSession)) return null;
                    const session = { ...await exchange({ code: query.get("code"), verifier: pending.verifier }), config };
                    if (!isCurrent()) return null;
                    const user = await profile(session.accessToken);
                    if (!isCurrent() || !matches(previousSession)) return null;
                    if ((requireExpiry && !Number.isFinite(session.expiresAt)) || (session.expiresAt !== null && session.expiresAt <= Date.now())) {
                        throw new Error(`${name} access token has expired. Please sign in again.`);
                    }
                    const canCommit = () => isCurrent() && matches(previousSession) &&
                        (session.expiresAt === null || session.expiresAt > Date.now());
                    const saved = await transaction.write(pending, canCommit, () => sessions.setItem(sessionKey,
                        JSON.stringify({ ...session, user: { id: user.id, name: user.name } }), true, canCommit));
                    if (saved === false || !isCurrent()) return null;
                    return user;
                });
            } catch (error) {
                if (!isCurrent()) return null;
                failed = true;
                await transaction.write(pending, isCurrent, () => cacheUser(previousSession, null, current, isCurrent));
                if (!isCurrent()) return null;
                throw error;
            } finally {
                const owned = handedOff ? isCurrent() : await transaction.finish(pending);
                if (!owned || current !== revision) return null;
                if (failed) {
                    this.error = true;
                    if (navigate) transaction.fail();
                }
                if (navigate) location.replace(returnTo);
            }
        },

        async signOut() {
            ++revision;
            this.error = false;
            await transaction.cancel(() => sessions.removeItem(sessionKey));
            return null;
        },
    };

    async function restoreSession() {
        if (refresh) return restoreRotatingSession();
        const current = revision;
        const stored = sessions.getItem(sessionKey);
        if (!stored) return null;
        const session = read(stored);
        if (!validSession(session)) {
            sessions.removeItem(sessionKey);
            return null;
        }
        try {
            const user = await profile(session.accessToken);
            if (current !== revision || !matches(session)) return null;
            if (!validSession(session)) {
                sessions.removeItem(sessionKey);
                return null;
            }
            if (await cacheUser(session, user) === false || current !== revision) return null;
            return user;
        } catch (error) {
            if (current !== revision || !matches(session)) return null;
            await cacheUser(session, null);
            if (current !== revision || !matches(session)) return null;
            if (error.status !== 401) throw error;
            sessions.removeItem(sessionKey);
            return null;
        }
    }
    async function restoreRotatingSession() {
        const current = revision;
        let session = read(sessions.getItem(sessionKey));
        try {
            // Rotation invalidates the old access token too: profile lookup shares the lock.
            return await withSessionLock(async () => {
                if (current !== revision) return null;
                session = read(sessions.getItem(sessionKey));
                if (!session) {
                    sessions.removeItem(sessionKey);
                    return null;
                }
                if (!validSession(session)) {
                    sessions.removeItem(sessionKey);
                    return null;
                }
                const refreshToken = async () => {
                    const next = { ...await refresh(session.refreshToken), config };
                    if (!matches(session)) return false;
                    // Keep accepted rotation even if a new sign-in started meanwhile.
                    // Its old refresh token has already been spent.
                    const user = read(sessions.getItem(sessionKey))?.user;
                    session = { ...next, ...(user ? { user } : {}) };
                    await sessions.setItem(sessionKey, JSON.stringify(session));
                    return true;
                };
                let refreshed = false;
                // Stock CMS refreshes omit expiry metadata; validate its current token first.
                if (!sessions.refreshLock && session.expiresAt <= Date.now() + 30000) {
                    if (!await refreshToken()) return null;
                    refreshed = true;
                }
                if (current !== revision || !matches(session)) return null;
                let user;
                try {
                    user = await profile(session.accessToken);
                } catch (error) {
                    if (error.status !== 401 || refreshed) throw error;
                    if (current !== revision || !matches(session) || !await refreshToken()) return null;
                    if (current !== revision) return null;
                    user = await profile(session.accessToken);
                }
                if (current !== revision || !matches(session)) return null;
                if (await cacheUser(session, user) === false || current !== revision) return null;
                return user;
            });
        } catch (error) {
            if (current !== revision || !matches(session)) return null;
            await cacheUser(session, null);
            if (current !== revision || !matches(session)) return null;
            if (!error.invalidGrant && error.status !== 401) throw error;
            sessions.removeItem(sessionKey);
            return null;
        }
    }
};
