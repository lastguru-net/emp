import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import Eleventy from "@11ty/eleventy";
import siteconfig from "../content/_data/siteconfig.js";
import register from "../_11ty/hash.js";

test("asset cache-busting URLs are stable and change with bundled inputs", async (t) => {
    const original = process.cwd();
    const fixture = await mkdtemp(join(tmpdir(), "emp-hashes-"));
    const authentication = siteconfig.authentication;
    const plugins = siteconfig.plugins;
    t.after(async () => {
        siteconfig.authentication = authentication;
        siteconfig.plugins = plugins;
        process.chdir(original);
        await rm(fixture, { recursive: true, force: true });
    });
    for (const dir of ["assets/css", "assets/js", "content/_data", "content/_includes", "content/utils", "extensions/postlist/local"]) {
        await mkdir(join(fixture, dir), { recursive: true });
    }
    const files = {
        "assets/css/theme.css": "body { color: black; }",
        "assets/js/post-card.js": "export const title = 'Original';",
        "content/_data/siteelements.json5": "{ features: { search: false } }",
        "content/_data/siteconfig.js": 'export default { lang: "en", internalUrls: [] };',
        "content/_data/inlinesvg.json5": '{ calendar: { viewBox: "0 0 24 24", path: "M1 1h12v12H1z" } }',
        "content/_includes/card.njk": '<div class="p-11">Card</div>',
        "extensions/postlist/local/postlist.njk": '<div class="m-11">List</div>',
        "extensions/postlist/local/browser.js": 'const label = "Original";',
        "content/utils/js.njk": 'const language = "{{ siteconfig.lang }}";',
        "package.json": '{ "dependencies": { "tailwindcss": "4.0.0" } }'
    };
    for (const [name, content] of Object.entries(files)) await writeFile(join(fixture, name), content);
    process.chdir(fixture);
    siteconfig.authentication = null;
    siteconfig.plugins = {};

    const filters = {};
    let beforeBuild;
    register({
        on(event, callback) { if (event === "eleventy.before") beforeBuild = callback; },
        addNunjucksAsyncFilter(name, fn) { filters[name] = fn; },
    });
    const build = async () => {
        beforeBuild();
        const hashUrl = path => new Promise((resolve, reject) =>
            filters.addDirHash(path, (error, result) => error ? reject(error) : resolve(result)));
        const paths = ["/assets/css/min.css", "/assets/js/min.js", "/assets/js/post-card.js"];
        const urls = await Promise.all(paths.map(hashUrl));
        const hashes = urls.map((value, index) => {
            assert.ok(value.startsWith(paths[index] + "?"), "the original public asset path is preserved");
            const url = new URL(value, "https://example.test");
            assert.ok(url.searchParams.get("hash"), "asset URLs carry a nonempty cache token");
            return url.searchParams.get("hash");
        });
        return { css: [hashes[0]], js: hashes.slice(1) };
    };
    const assertChanged = (actual, previous, message) => {
        for (let index = 0; index < previous.length; index++) assert.notEqual(actual[index], previous[index], message);
    };
    const baseline = await build();
    assert.deepEqual(await build(), baseline, "unchanged build inputs produce stable URLs");

    for (const [name, content, affected] of [
        ["assets/css/theme.css", "body { color: blue; }", ["css"]],
        ["assets/js/post-card.js", "export const title = 'Changed';", ["js"]],
        ["content/_data/siteconfig.js", 'export default { lang: "lv", internalUrls: [] };', ["js"]],
        ["content/_data/inlinesvg.json5", '{ calendar: { viewBox: "0 0 24 24", path: "M2 2h10v10H2z" } }', ["js"]],
        ["content/_includes/card.njk", '<div class="p-12">Card</div>', ["css"]],
        ["extensions/postlist/local/postlist.njk", '<div class="m-12">List</div>', ["css"]],
        ["extensions/postlist/local/browser.js", 'const label = "Changed";', ["js"]],
        ["content/_data/siteelements.json5", "{ features: { search: true } }", ["css", "js"]],
        ["package.json", '{ "dependencies": { "tailwindcss": "4.1.0" } }', ["css", "js"]]
    ]) {
        await writeFile(name, content);
        const changed = await build();
        for (const type of affected) assertChanged(changed[type], baseline[type], `${name} invalidates ${type} URLs`);
        await writeFile(name, files[name]);
    }

    siteconfig.plugins = { "syntax-highlighting": true };
    assertChanged((await build()).css, baseline.css, "plugin CSS invalidates stylesheet URLs");

    siteconfig.authentication = { method: "test", options: { name: "First identity" } };
    const withAuthentication = await build();
    assertChanged(withAuthentication.js, baseline.js, "the selected authentication bundle invalidates JS URLs");
    siteconfig.authentication = { method: "test", options: { name: "Second identity" } };
    assertChanged((await build()).js, withAuthentication.js, "authentication options also change the generated bundle");
});

test("addHash resolves generated output URLs and refreshes source tokens across builds", async (t) => {
    const original = process.cwd();
    const fixture = await mkdtemp(join(tmpdir(), "emp-source-hashes-"));
    t.after(async () => {
        process.chdir(original);
        await rm(fixture, { recursive: true, force: true });
    });
    process.chdir(fixture);
    for (const dir of ["assets/js", "content/_includes", "content/images"]) await mkdir(dir, { recursive: true });
    await writeFile("assets/js/copied.js", "window.copied = 1;");
    await writeFile("content/images/icon.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await writeFile("content/_includes/shared.njk", "window.shared = 1;");
    const template = `---
eleventyExcludeFromCollections: true
pagination:
  data: languages
  size: 1
  alias: language
languages: [en, lv]
permalink: /assets/js/{{ language }}.js
---
window.language = "{{ language }}";
{% include "shared.njk" %}`;
    await writeFile("content/bundle.njk", template);
    await writeFile("content/index.njk", `{{ '/assets/js/en.js' | addHash | url }}
{{ '/assets/js/lv.js' | addHash | url }}
{{ '/assets/js/copied.js' | addHash | url }}
{{ '/images/icon.svg' | addHash | url }}`);
    const output = join(fixture, "output");
    const site = new Eleventy("content", output, {
        pathPrefix: "/blog/", quietMode: true,
        config(config) {
            config.addPlugin(register);
            config.addPassthroughCopy("assets");
        }
    });
    const build = async () => {
        await site.write();
        const urls = (await readFile(join(output, "index.html"), "utf8")).trim().split(/\s+/);
        assert.deepEqual(urls.map(value => value.split("?")[0]), [
            "/blog/assets/js/en.js", "/blog/assets/js/lv.js", "/blog/assets/js/copied.js", "/blog/images/icon.svg"
        ]);
        return urls.map(value => {
            const token = new URL(value, "https://example.test").searchParams.get("hash");
            assert.ok(token);
            return token;
        });
    };
    const baseline = await build();
    assert.equal(baseline[0], baseline[1], "outputs from one source share its hash, not their rendered-content hashes");
    assert.notEqual(await readFile(join(output, "assets/js/en.js"), "utf8"), await readFile(join(output, "assets/js/lv.js"), "utf8"));
    assert.equal(await readFile(join(output, "assets/js/copied.js"), "utf8"), "window.copied = 1;");
    assert.deepEqual(await build(), baseline, "unchanged sources retain their tokens");

    await writeFile("content/bundle.njk", template + "\nwindow.changed = true;");
    await writeFile("assets/js/copied.js", "window.copied = 2;");
    const changed = await build();
    assert.notEqual(changed[0], baseline[0], "generated script token follows its source template");
    assert.equal(changed[0], changed[1]);
    assert.notEqual(changed[2], baseline[2], "passthrough script token follows its source asset");
    assert.equal(changed[3], baseline[3], "existing image-path remapping remains supported");
});
