const textTypes = ["text", "email", "textarea"];
const choiceTypes = ["radio", "select"];
const baseKeys = ["name", "type", "label", "default", "required", "readOnly"];
const nonempty = (value) => typeof value === "string" && value.trim() !== "";
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);


export function renderFields(fields, prefix, escape, strings) {
    if (!Array.isArray(fields) || fields.length === 0) {
        throw new Error("expected a nonempty array of form fields");
    }
    const names = new Set();
    return fields.map((field, index) => {
        const check = (condition, message) => {
            if (!condition) throw new Error(`field ${index + 1}: ${message}`);
        };
        const checkKeys = (record, allowed) => {
            for (const key of Object.keys(record)) check(allowed.includes(key), `unknown property "${key}"`);
        };
        check(object(field), "expected an object");
        if (field.type === "note") {
            checkKeys(field, ["type", "text"]);
            check(nonempty(field.text), "note text must be a nonempty string");
            return `<p>${escape(field.text)}</p>`;
        }
        const { type, name, label = name, required = false, readOnly = false, default: initial } = field;
        const text = textTypes.includes(type);
        const choices = choiceTypes.includes(type);
        check(nonempty(name) && nonempty(label), "name and label must be nonempty strings");
        check(!names.has(name), `duplicate name "${name}"`);
        names.add(name);
        if (type === "button") {
            checkKeys(field, ["type", "name", "label", "variant"]);
            const { variant = "neutral" } = field;
            check(nonempty(variant), "button variant must be a nonempty string");
            const button = `<button type="button" class="emp-form-button" name="${escape(name)}" data-variant="${escape(variant)}">${escape(label)}</button>`;
            const open = fields[index - 1]?.type === "button" ? "" : '<div class="emp-form-actions">';
            const close = fields[index + 1]?.type === "button" ? "" : "</div>";
            return open + button + close;
        }
        check(text || choices || type === "checkbox", `unsupported type "${type}"`);
        checkKeys(field, baseKeys.concat(text ? ["maxlength", "placeholder"] : choices ? ["options"] : []));
        check(typeof required === "boolean" && typeof readOnly === "boolean", "required and readOnly must be booleans");

        const id = `${prefix}-${index + 1}`;
        const caption = escape(label) + (required ? ' <span aria-hidden="true">*</span>' : "");
        // Without a submit-capable form owner, isolate radio groups across blocks.
        const nameAttr = ` name="${type === "radio" ? prefix + ":" : ""}${escape(name)}"`;
        const state = readOnly ? (text ? " readonly" : " disabled") : required ? " required" : "";
        const attrs = ` id="${id}"${nameAttr}${state}`;
        const labeled = (control, hint = "") =>
            `<div><label for="${id}">${caption}</label> ${control}${hint}</div>`;

        if (text) {
            const { maxlength, placeholder } = field;
            check(initial === undefined || typeof initial === "string", "default must be a string");
            check(placeholder === undefined || typeof placeholder === "string", "placeholder must be a string");
            // Match the value shown by the native control for the initial counter.
            let value = initial ?? "";
            if (type === "textarea") value = value.replace(/\r\n?/g, "\n");
            else value = value.replace(/[\r\n]/g, "");
            if (type === "email") value = value.replace(/^[\t\f ]+|[\t\f ]+$/g, "");
            let limits = "", hint = "";
            if (maxlength !== undefined) {
                check(Number.isSafeInteger(maxlength) && maxlength >= 0, "maxlength must be a nonnegative integer");
                limits = ` maxlength="${maxlength}" aria-describedby="${id}-count"`;
                hint = ` <small id="${id}-count">${value.length}/${maxlength}</small>`;
            }
            const props = attrs + limits + (placeholder === undefined ? "" : ` placeholder="${escape(placeholder)}"`);
            // HTML consumes the first LF; encode value line breaks so production minification preserves them.
            return labeled(type === "textarea"
                ? `<textarea${props}>\n${escape(value).replaceAll("\n", "&#10;")}</textarea>`
                : `<input type="${type}"${props} value="${escape(value)}" />`, hint);
        }
        if (!choices) {
            check(initial === undefined || typeof initial === "boolean", "checkbox default must be boolean");
            return `<div><input type="checkbox"${attrs}${initial ? " checked" : ""} /> <label for="${id}">${caption}</label></div>`;
        }

        check(Array.isArray(field.options) && field.options.length > 0, "expected a nonempty options array");
        const values = new Set();
        const controls = field.options.map((option, n) => {
            check(object(option) && nonempty(option.value), "options need a nonempty string value");
            const { label = option.value } = option;
            check(nonempty(label), "option label must be a nonempty string");
            checkKeys(option, ["value", "label"]);
            check(!values.has(option.value), `duplicate option value "${option.value}"`);
            values.add(option.value);
            const value = ` value="${escape(option.value)}"`;
            const title = escape(label);
            const match = option.value === initial;
            if (type === "select") return `<option${value}${match ? " selected" : ""}>${title}</option>`;
            const optionId = `${id}-${n + 1}`;
            return `<div><input type="radio" id="${optionId}"${nameAttr}${value}${state}${match ? " checked" : ""} /> <label for="${optionId}">${title}</label></div>`;
        }).join("\n");
        check(initial === undefined || values.has(initial), "default does not match an option value");
        if (type === "radio") return `<fieldset><legend>${caption}</legend>\n${controls}\n</fieldset>`;
        return labeled(`<select${attrs}><option value="">${escape(strings.form_choose_option)}</option>\n${controls}\n</select>`);
    }).join("\n");
}
