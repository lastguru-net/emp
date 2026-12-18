// Shared browser transport, not a provider/session implementation. Initial
// requests may return in another tab; our own return-page handoff stays local.
const createOAuthTransaction = ({ pendingKey, errorKey, redirectUri, config }) => {
    const read = value => {
        try { return JSON.parse(value); } catch { return null; }
    };
    const locked = action => navigator.locks.request(pendingKey, { signal: AbortSignal.timeout(10000) }, action);
    const handoff = () => read(sessionStorage.getItem(pendingKey));
    const returning = (pending, callback) => typeof pending?.callback === "string" && pending.returnTo === callback.href;
    const active = pending => {
        const value = read(localStorage.getItem(pendingKey));
        return Boolean(pending && value?.claimed === true && value.state === pending.state);
    };
    const clear = () => {
        sessionStorage.removeItem(pendingKey);
        sessionStorage.removeItem(errorKey);
    };
    return {
        clear,
        active,
        waiting(state) {
            const value = read(localStorage.getItem(pendingKey));
            return value?.state === state && !value.claimed;
        },
        error() {
            const value = Boolean(sessionStorage.getItem(errorKey));
            sessionStorage.removeItem(errorKey);
            return value;
        },
        start(pending, isCurrent) {
            if (!isCurrent()) return;
            // Supersede in-flight work before waiting for a storage commit.
            localStorage.removeItem(pendingKey);
            return locked(() => {
                if (!isCurrent()) return;
                localStorage.setItem(pendingKey, JSON.stringify({ ...pending, config, createdAt: Date.now(), returnTo: location.href }));
            });
        },
        recognizes(callback) {
            return returning(handoff(), callback) || (`${callback.origin}${callback.pathname}` === redirectUri &&
                callback.searchParams.has("state") && (callback.searchParams.has("code") || callback.searchParams.has("error")));
        },
        async claim(callback, isCurrent) {
            let pending = handoff();
            const isReturn = returning(pending, callback);
            if (isReturn) pending = await locked(() => {
                if (!isCurrent()) return null;
                const value = read(localStorage.getItem(pendingKey));
                sessionStorage.removeItem(pendingKey);
                // A duplicated tab may copy sessionStorage. Claim the handoff
                // once across tabs too, without sharing its code or verifier.
                if (!active(pending) || value.handoff !== true) return null;
                localStorage.setItem(pendingKey, JSON.stringify({ state: pending.state, claimed: true }));
                return pending;
            });
            else pending = await locked(() => {
                if (!isCurrent()) return null;
                const value = read(localStorage.getItem(pendingKey));
                // Unrelated, duplicate and superseded callbacks cannot consume a login.
                if (!value || value.claimed || value.callback || value.returnTo === callback.href ||
                    callback.searchParams.getAll("state").length !== 1 || callback.searchParams.get("state") !== value.state) return null;
                // Retain only a cancellation marker until completion. Logout or a
                // newer sign-in invalidates it, even when no old session existed.
                localStorage.setItem(pendingKey, JSON.stringify({ state: value.state, claimed: true }));
                return value;
            });
            if (!isCurrent() || !active(pending)) return null;
            const query = new URLSearchParams(isReturn ? pending.callback : callback.search);
            if (!isReturn) history.replaceState(null, "", redirectUri);
            sessionStorage.removeItem(pendingKey);
            let returnTo = redirectUri;
            try {
                const url = new URL(pending.returnTo);
                if (url.origin === location.origin && !url.username && !url.password) returnTo = url.href;
            } catch {}
            const destination = new URL(returnTo);
            const navigate = !isReturn && (destination.pathname !== callback.pathname || Boolean(destination.search));
            if (!isReturn && !navigate && destination.hash) location.replace(returnTo);
            return { pending, query, returning: isReturn, returnTo, navigate };
        },
        valid({ pending, query }) {
            return pending.config === config && Number.isFinite(pending.createdAt) && pending.createdAt <= Date.now() &&
                Date.now() - pending.createdAt <= 10 * 60 * 1000 && /^[A-Za-z0-9_-]{43}$/.test(pending.state) &&
                query.getAll("state").length === 1 && query.get("state") === pending.state;
        },
        handoff({ pending, query, returnTo }, guard, isCurrent) {
            return locked(() => {
                if (!active(pending) || !isCurrent()) return false;
                localStorage.setItem(pendingKey, JSON.stringify({ state: pending.state, claimed: true, handoff: true }));
                sessionStorage.setItem(pendingKey, JSON.stringify({ ...pending, ...guard, returnTo, callback: query.toString() }));
                return true;
            });
        },
        fail() { sessionStorage.setItem(errorKey, "1"); },
        // No provider network work inside this lock. Session adapters must also
        // check isCurrent at their actual write, after any adapter-local await.
        write(pending, isCurrent, save) {
            return locked(() => active(pending) && isCurrent() ? save() : false);
        },
        finish(pending) {
            return locked(() => {
                if (!active(pending)) return false;
                localStorage.removeItem(pendingKey);
                return true;
            });
        },
        cancel(removeSession) {
            clear();
            // Stop in-flight callbacks immediately, even while a queued start or
            // claim holds the lock. The locked removal also cancels those starts.
            localStorage.removeItem(pendingKey);
            removeSession();
            return locked(() => {
                localStorage.removeItem(pendingKey);
                removeSession();
            });
        },
    };
};
