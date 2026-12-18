import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import siteconfig from "../content/_data/siteconfig.js";

test("the author directory paginates authors, not their archive pages", t => {
    const root = mkdtempSync(path.join(tmpdir(), "emp-author-directory-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const write = (file, text) => writeFileSync(path.join(root, file), text);
    mkdirSync(path.join(root, "content/_includes"), { recursive: true });
    for (const name of ["author.njk", "tag.njk"]) {
        copyFileSync(new URL("../content/" + name, import.meta.url), path.join(root, "content", name));
    }
    const plugins = ["collections", "dates", "filters"].map(name => new URL("../_11ty/" + name + ".js", import.meta.url).href);
    write("eleventy.config.mjs", `export default async config => {
        for (const url of ${JSON.stringify(plugins)}) config.addPlugin((await import(url)).default);
        config.addGlobalData("siteconfig", ${JSON.stringify({ pagination: siteconfig.pagination })});
        return { dir: { input: "content" } };
    };`);
    write("content/_includes/base.njk", "{{ content | safe }}");
    write("content/_includes/postlist.njk", "{% for post in posts %}{{ post.url }}\n{% endfor %}");
    const { postsPerPage: size, authorLinkPrefix, tagLinkPrefix } = siteconfig.pagination;
    const authors = Array.from({ length: size + 1 }, (_, i) => "writer" + i);
    // The first author also needs more than one page of works.
    for (const [i, author] of [...authors, ...Array(size).fill(authors[0])].entries()) {
        write(`content/work-${i}.md`, `---\nauthor: ${author}\n---\nA work.\n`);
    }
    execFileSync(process.execPath, [path.join(import.meta.dirname, "../node_modules/@11ty/eleventy/cmd.cjs"), "--quiet"], { cwd: root });
    const exists = url => existsSync(path.join(root, "_site", url, "index.html"));
    const entries = url => readFileSync(path.join(root, "_site", url, "index.html"), "utf8").trim().split(/\s+/);
    const directory = tagLinkPrefix + "authorcard/";
    const first = entries(directory), second = entries(directory + "1/");
    assert.ok(exists(authorLinkPrefix + authors[0] + "/1/"), "the author's continuation page still exists");
    assert.deepEqual([first.length, second.length], [size, 1]);
    assert.deepEqual([...first, ...second].sort(), authors.map(author => authorLinkPrefix + author + "/").sort());
    assert.equal(exists(directory + "2/"), false);
});
