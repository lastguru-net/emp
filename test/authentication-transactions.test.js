import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { renderAuthenticationMethod } from "../_11ty/authentication.js";

const site = "https://emp.test/blog/";
const storage = () => {
    const values = new Map();
    return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
};
const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
};
function sharedBrowser() {
    const tails = new Map();
    return { localStorage: storage(), navigator: { locks: { request(key, _options, action) {
        const next = (tails.get(key) ?? Promise.resolve()).then(action);
        tails.set(key, next.catch(() => {}));
        return next;
    } } } };
}
async function tab(method, shared = sharedBrowser(), href = site, crypto = webcrypto) {
    const source = await renderAuthenticationMethod({ method, options: { clientId: "client" } }, site);
    const sessionStorage = storage(), calls = [];
    const pendingKey = `emp.${method}.pending`, sessionKey = `emp.${method}.session`;
    const location = { href, origin: new URL(href).origin, assign(url) { this.assigned = url; }, replace(url) { this.href = url; } };
    const h = {
        shared, sessionStorage, location, calls, pendingKey, sessionKey,
        respond: url => Response.json(url.endsWith("/user") ? { id: 42, login: "person", username: "person", name: "Signed in" }
            : { access_token: "access", refresh_token: "refresh", token_type: "bearer", expires_in: 3600 }),
        load() {
            const context = { ...shared, sessionStorage, location, URL, URLSearchParams, TextEncoder, Uint8Array, btoa, crypto, AbortSignal,
                history: { replaceState(_s, _t, url) { location.href = url; } },
                fetch: (url, init) => { calls.push({ url, init }); return h.respond(url, init); } };
            vm.runInNewContext(source + "\nglobalThis.auth = authentication;", context);
            h.auth = context.auth;
        },
        async start() {
            await h.auth.signIn();
            return new URL(location.assigned).searchParams.get("state");
        },
        callback(state, query = "code=code") { location.href = `${site}?${query}&state=${state}`; },
        async complete() {
            const result = await h.auth.restore();
            if (!JSON.parse(sessionStorage.getItem(pendingKey))?.callback) return result;
            h.load();
            return h.auth.restore();
        },
    };
    h.load();
    return h;
}

// Browser-owned OAuth must survive a same-origin new-tab return without accepting
// a foreign/replayed login. Exercise both real providers through their public
// interface; locks model separate lock names, not one globally serialized queue.
for (const method of ["github", "gitlab"]) {
    test(method + ": a new tab completes one browser-bound login before/after the page handoff", async () => {
        for (const returnTo of [site, site + "post/?view=full#comments"]) {
            const shared = sharedBrowser();
            const start = await tab(method, shared, returnTo);
            const state = await start.start();
            const pending = JSON.parse(shared.localStorage.getItem(start.pendingKey));
            assert.equal(start.sessionStorage.getItem(start.pendingKey), null);
            const foreign = await tab(method);
            foreign.callback(state);
            assert.equal(await foreign.auth.restore(), null);
            assert.equal(foreign.calls.length, 0);
            const returned = await tab(method, shared);
            returned.callback(state);
            const first = await returned.auth.restore();
            assert.equal(returned.location.href, returnTo);
            if (returnTo !== site) {
                assert.equal(first, null);
                assert.equal(returned.calls.length, 0, "Content return precedes provider calls");
                assert.deepEqual(JSON.parse(shared.localStorage.getItem(start.pendingKey)), { state, claimed: true, handoff: true });
                returned.load();
                assert.equal((await returned.auth.restore()).name, "Signed in");
            } else assert.equal(first.name, "Signed in");
            assert.equal(returned.calls.length, 2);
            const request = returned.calls[0].init;
            assert.equal(method === "github" ? JSON.parse(request.body).codeVerifier : request.body.get("code_verifier"), pending.verifier);
            assert.equal(shared.localStorage.getItem(start.pendingKey), null);
            assert.equal(returned.sessionStorage.getItem(start.pendingKey), null);
        }
    });

    test(method + ": competing callbacks claim once and unrelated or superseded state cannot cancel the latest login", async () => {
        const shared = sharedBrowser();
        const a = await tab(method, shared), b = await tab(method, shared);
        const old = await a.start(), state = await b.start();
        const pending = shared.localStorage.getItem(a.pendingKey);
        for (const query of [`code=code&state=${old}`, `code=code&state=${state}&state=${state}`]) {
            a.location.href = site + "?" + query;
            assert.equal(await a.auth.restore(), null);
            assert.equal(a.location.href, site + "?" + query);
            assert.equal(shared.localStorage.getItem(a.pendingKey), pending);
        }
        a.callback(state); b.callback(state);
        const results = await Promise.all([a.auth.restore(), b.auth.restore()]);
        assert(results.some(result => result?.name === "Signed in"));
        assert.equal([...a.calls, ...b.calls].filter(call => !call.url.endsWith("/user")).length, 1);
        assert.equal(shared.localStorage.getItem(a.pendingKey), null);
    });

    test(method + ": a cloned return-page handoff can exchange only once", async () => {
        const shared = sharedBrowser();
        const a = await tab(method, shared, site + "post/");
        a.callback(await a.start());
        await a.auth.restore();
        const b = await tab(method, shared, a.location.href);
        // Duplicating a browser tab can copy sessionStorage, not just its URL.
        b.sessionStorage.setItem(a.pendingKey, a.sessionStorage.getItem(a.pendingKey));
        a.load();
        const entered = deferred(), release = deferred();
        for (const h of [a, b]) {
            const respond = h.respond;
            h.respond = async (...args) => { entered.resolve(); await release.promise; return respond(...args); };
        }
        const completing = Promise.all([a.auth.restore(), b.auth.restore()]);
        await entered.promise;
        await new Promise(resolve => setImmediate(resolve));
        release.resolve();
        await completing;
        assert.equal([...a.calls, ...b.calls].filter(call => !call.url.endsWith("/user")).length, 1);
        assert.equal(shared.localStorage.getItem(a.pendingKey), null);
    });

    // Logout must cancel even the first login, when comparing old/new token
    // records alone cannot distinguish two absent sessions.
    test(method + ": another tab cancels a first login during preparation, claim, handoff or provider work", async () => {
        for (const phase of ["preparation", "claim", "handoff", "network", "locked-cancel"]) {
            const shared = sharedBrowser();
            const entered = deferred(), release = deferred();
            const crypto = phase === "preparation" ? { getRandomValues: values => webcrypto.getRandomValues(values),
                subtle: { digest: async (...args) => { entered.resolve(); await release.promise; return webcrypto.subtle.digest(...args); } } } : webcrypto;
            const a = await tab(method, shared, phase === "handoff" ? site + "post/" : site, crypto);
            const b = await tab(method, shared);
            if (phase === "preparation") {
                const starting = a.auth.signIn();
                await entered.promise;
                await b.auth.signOut();
                release.resolve();
                await starting;
                assert.equal(a.location.assigned, undefined);
            } else {
                const state = await a.start();
                a.callback(state);
                let completing;
                if (phase === "claim") {
                    const held = shared.navigator.locks.request(a.pendingKey, {}, async () => { entered.resolve(); await release.promise; });
                    await entered.promise;
                    const logout = b.auth.signOut();
                    completing = a.complete();
                    release.resolve();
                    await held; await logout;
                } else if (phase === "handoff") {
                    await a.auth.restore();
                    assert.equal(a.location.href, site + "post/");
                    await b.auth.signOut();
                    a.load();
                    completing = a.auth.restore();
                } else {
                    const respond = a.respond;
                    a.respond = async (...args) => { entered.resolve(); await release.promise; return respond(...args); };
                    completing = a.complete();
                    await entered.promise;
                    if (phase === "locked-cancel") {
                        const locked = deferred(), unlock = deferred();
                        const held = shared.navigator.locks.request(a.pendingKey, {}, async () => { locked.resolve(); await unlock.promise; });
                        await locked.promise;
                        const logout = b.auth.signOut();
                        release.resolve();
                        await new Promise(resolve => setImmediate(resolve));
                        assert.equal(shared.localStorage.getItem(a.sessionKey), null, "Queued logout prevents writes before lock release");
                        unlock.resolve();
                        await held; await logout;
                    } else {
                        await b.auth.signOut();
                        release.resolve();
                    }
                }
                assert.equal(await completing, null);
            }
            assert.equal(shared.localStorage.getItem(a.sessionKey), null);
            assert.equal(shared.localStorage.getItem(a.pendingKey), null);
            assert.equal(a.auth.error, false);
            if (!["network", "locked-cancel"].includes(phase)) assert.equal(a.calls.length, 0);
        }
    });

    test(method + ": a newer login invalidates an in-flight callback without stale errors or deleting the new transaction", async () => {
        for (const failure of [false, true]) {
            const shared = sharedBrowser(), entered = deferred(), release = deferred();
            const a = await tab(method, shared), b = await tab(method, shared);
            a.callback(await a.start());
            const respond = a.respond;
            a.respond = async (...args) => { entered.resolve(); await release.promise; return failure ? new Response(null, { status: 503 }) : respond(...args); };
            const completing = a.auth.restore();
            await entered.promise;
            const state = await b.start();
            const next = shared.localStorage.getItem(a.pendingKey);
            release.resolve();
            assert.equal(await completing, null);
            assert.equal(a.auth.error, false);
            assert.equal(shared.localStorage.getItem(a.pendingKey), next);
            assert.equal(shared.localStorage.getItem(a.sessionKey), null);
            b.callback(state);
            assert.equal((await b.auth.restore()).name, "Signed in");
        }
    });
}

// The extension contract also supports confidential providers without PKCE and
// richer live identity. Exercise that capability without naming a private provider.
test("shared OAuth supports state-only authorization and never persists rich profile fields", async () => {
    const source = (await Promise.all(["oauth-transaction.js", "oauth-browser.js"].map(name =>
        readFile(new URL(`../extensions/authentication/${name}`, import.meta.url), "utf8")))).join("\n");
    const shared = sharedBrowser(), sessionStorage = storage();
    const location = { href: site, origin: new URL(site).origin, assign(url) { this.assigned = url; } };
    const identity = { id: "subject", name: "Verified Person", claims: { privateField: "live-only" } };
    const context = { ...shared, sessionStorage, location, URL, URLSearchParams, TextEncoder, Uint8Array, btoa, crypto: webcrypto, AbortSignal,
        history: { replaceState(_s, _t, url) { location.href = url; } },
        protocol: {
            name: "Example", key: "emp.example", clientId: "client", redirectUri: site, config: "example-config", pkce: false, requireExpiry: true,
            authorize({ state, challenge }) {
                assert.equal(challenge, undefined);
                return "https://identity.test/authorize?state=" + state;
            },
            exchange: async ({ verifier }) => {
                assert.equal(verifier, undefined);
                return { accessToken: "token", expiresAt: Date.now() + 60000 };
            },
            profile: async () => identity,
        },
    };
    vm.runInNewContext(source + "\nglobalThis.auth = createOAuthBrowser(protocol);", context);
    await context.auth.signIn();
    const state = new URL(location.assigned).searchParams.get("state");
    assert.match(state, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(JSON.parse(shared.localStorage.getItem("emp.example.pending")).verifier, undefined);
    location.href = `${site}?code=code&state=${state}`;
    assert.equal(await context.auth.restore(), identity);
    const session = JSON.parse(shared.localStorage.getItem("emp.example.session"));
    assert.deepEqual(session.user, { id: identity.id, name: identity.name });
    assert.equal(JSON.stringify(session).includes("live-only"), false);
    assert.equal(shared.localStorage.getItem("emp.example.pending"), null);
    shared.localStorage.setItem("emp.example.session", JSON.stringify({ ...session, expiresAt: null }));
    assert.equal(context.auth.cached(), null, "Required provider expiry also applies to stored sessions");
    assert.equal(await context.auth.restore(), null);
    assert.equal(shared.localStorage.getItem("emp.example.session"), null);
});
