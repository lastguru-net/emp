import assert from "node:assert/strict";
import test from "node:test";
import { createMarkdownLibrary } from "../_11ty/markdown.js";

const md = await createMarkdownLibrary();
const block = (...fields) => `:::emp-form\n${JSON.stringify(fields, null, 2)}\n:::`;
const text = { type: "text", name: "nickname", label: "Nickname" };
const radio = { type: "radio", name: "visibility", label: "Visibility",
    options: [{ value: "public", label: "Public" }, { value: "private", label: "Private" }] };

test("Markdown text controls expose labels, native constraints and an associated initial count", () => {
    const html = md.render(block(
        { ...text, required: true, placeholder: 'A "name"' },
        { type: "email", name: "email", label: "Email", default: "me@example.org", readOnly: true },
        { type: "textarea", name: "bio", label: "<About>", maxlength: 8, default: "🙂 &" }
    ));
    const [nickname, email] = html.match(/<input\b[^>]*>/g);
    assert.match(nickname, /\brequired\b/);
    assert.match(nickname, /placeholder="A &quot;name&quot;"/);
    assert.ok(html.includes(`for="${nickname.match(/\bid="([^"]+)"/)[1]}"`));
    assert.match(email, /type="email"/);
    assert.match(email, /value="me@example.org"/);
    assert.match(email, /\breadonly\b/i);
    assert.match(html, /&lt;About&gt;/);
    const [bio] = html.match(/<textarea\b[^>]*>/g);
    assert.match(bio, /maxlength="8"/);
    const hint = bio.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(html.includes(`id="${hint}"`));
    assert.match(html, /4\s*\/\s*8/);
    assert.match(html, /🙂 &amp;<\/textarea>/);
    assert.doesNotMatch(html, /<form\b/); // Enter cannot implicitly submit field values.
});

test("choices preserve their defaults and repeated radio groups are independent", () => {
    const select = { ...radio, type: "select", name: "audience", label: "Audience" };
    const html = md.render([
        block({ ...radio, default: "private" }, { ...select, default: "public", readOnly: true },
            { type: "checkbox", name: "agree", label: "Agree", default: true }),
        block(radio, select)
    ].join("\n\n"));
    const inputs = html.match(/<input\b[^>]*>/g);
    const radios = inputs.filter(tag => tag.includes('type="radio"'));
    assert.equal(radios.length, 4);
    const names = radios.map(tag => tag.match(/\bname="([^"]+)"/)[1]);
    assert.equal(names[0], names[1]);
    assert.equal(names[2], names[3]);
    assert.notEqual(names[0], names[2]);
    assert.deepEqual(radios.filter(tag => /\bchecked\b/.test(tag)).map(tag => tag.match(/value="([^"]+)"/)[1]), ["private"]);
    assert.match(inputs.find(tag => tag.includes('type="checkbox"')), /\bchecked\b/);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    assert.match(html, /<legend\b[^>]*>Visibility/);
    const [locked, empty] = html.match(/<select\b[\s\S]*?<\/select>/g);
    assert.match(locked, /<select\b[^>]*\bdisabled\b/);
    assert.match(locked, /<option\b(?=[^>]*value="public")(?=[^>]*\bselected\b)[^>]*>/);
    assert.match(empty, /<select\b[^>]*>\s*<option\b[^>]*value=""/);
});

test("a fenced form is a copyable example, not a live control", () => {
    const html = md.render(["```markdown", block(text), "```", "", "- [ ] Task"].join("\n"));
    assert.match(html, /<code\b[^>]*>:::emp-form/);
    assert.match(html, /task-list-item-checkbox/);
    assert.doesNotMatch(html, /type="text"/);
});

test("required and read-only describe controls, not data required at build time", () => {
    const html = md.render(block(
        { ...text, type: "email", required: true, readOnly: true },
        { ...radio, required: true, readOnly: true },
        { ...text, name: "note", default: "first\nlast", maxlength: 4 }
    ));
    assert.match(html, /type="email"[^>]*readonly/);
    assert.match(html, /type="radio"[^>]*disabled/);
    assert.match(html, /value="firstlast"/);
    assert.match(html, /9\/4/);
});

test("omitted labels display the field name or option value as plain text", () => {
    const options = [{ value: "A&B" }];
    const html = md.render(block({ type: "text", name: "nickname" },
        { type: "radio", name: "visibility", options }, { type: "select", name: "language", options }));
    assert.match(html, />nickname<\/label>/);
    assert.match(html, /<legend>visibility<\/legend>/);
    assert.match(html, />language<\/label>/);
    assert.match(html, />A&amp;B<\/label>/);
    assert.match(html, />A&amp;B<\/option>/);
});

test("embedded forms keep compact, deterministic IDs across distinct Markdown sources", () => {
    const renderId = path => md.render(block(text), { page: { inputPath: path } }).match(/<input\b[^>]*\bid="([^"]+)"/)[1];
    const parent = "content/posts/a-deeply-nested-directory/example.md";
    const id = renderId(parent);
    assert.ok(id.length <= 20);
    assert.notEqual(renderId("content/posts/updates/example.md"), id);
    assert.equal(renderId(parent), id);
});

test("multiple named buttons render in order without implicit submit or reset", () => {
    const html = md.render(block(
        { type: "button", name: "preview", label: "Preview & edit", variant: "primary" },
        { type: "button", name: "cancel" }
    ));
    const buttons = [...html.matchAll(/<button ([^>]+)>(.*?)<\/button>/g)];
    assert.deepEqual(buttons.map(match => match[2]), ["Preview &amp; edit", "cancel"]);
    for (const [index, [name, variant]] of [["preview", "primary"], ["cancel", "neutral"]].entries()) {
        assert.ok(buttons[index][1].includes('type="button"'));
        assert.ok(buttons[index][1].includes(`name="${name}"`));
        assert.ok(buttons[index][1].includes(`data-variant="${variant}"`));
    }
});

test("unnamed notes render as plain text between action rows", () => {
    const button = name => ({ type: "button", name });
    const html = md.render(block(button("first"), button("second"),
        { type: "note", text: "<strong>Not bold</strong>" }, button("last")));
    assert.equal((html.match(/class="emp-form-actions"/g) || []).length, 2);
    assert.match(html, /second<\/button><\/div>\s*<p>&lt;strong&gt;Not bold&lt;\/strong&gt;<\/p>\s*<div class="emp-form-actions"><button/);
});

test("malformed definitions fail the build rather than silently changing the form", () => {
    assert.throws(() => md.render(":::emp-form\n[]"), /clos|terminat/i);
    assert.throws(() => md.render(block(text, text)), /duplicate|unique/i);
    assert.throws(() => md.render(block({ ...radio, default: "missing" })), /default/i);
});
