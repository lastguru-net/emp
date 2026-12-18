import { hash } from "node:crypto";
import { renderFields } from "./form-fields.js";

export default (md, strings) => {
    // Work on original line boundaries: markers in a list, quote, or code
    // block are not top-level directives.
    const formBlock = (state, start, end, silent) => {
        const from = state.bMarks[start];
        if ((from > 0 && state.src[from - 1] !== "\n") ||
            state.src.slice(from, state.eMarks[start]) !== ":::emp-form") return false;
        if (silent) return true;

        let close = start + 1;
        while (close < end && state.src.slice(state.bMarks[close], state.eMarks[close]) !== ":::") close++;
        const location = `emp-form at line ${start + 1}`;
        if (close === end) throw new Error(`${location}: missing closing :::`);
        try {
            const fields = JSON.parse(state.src.slice(state.bMarks[start + 1], state.bMarks[close]));
            // Post updates may be rendered independently and embedded together.
            const source = `${state.env.page?.inputPath ?? ""}:${start + 1}`;
            const prefix = "ef-" + hash("sha256", source, "base64url").slice(0, 11);
            const html = renderFields(fields, prefix, md.utils.escapeHtml, strings);
            const token = state.push("html_block", "", 0);
            token.map = [start, close + 1];
            token.content = `<div class="emp-form">\n${html}\n</div>\n`;
        } catch (error) {
            throw new Error(`${location}: ${error.message}`, { cause: error });
        }
        state.line = close + 1;
        return true;
    };
    md.block.ruler.before("paragraph", "emp_form", formBlock, { alt: ["paragraph"] });
};
