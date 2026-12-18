import { existsSync } from "node:fs";
import path from "node:path";
import { toDate } from "../../_11ty/dates.js";

export default {
    eleventyComputed: {
        updateParent: ({ page, date }) => {
            const input = path.normalize(page.inputPath);
            const parent = path.dirname(input) + ".md";
            if (!existsSync(parent)) return;
            if (!date) throw new Error(`Post update requires a date: ${input}`);
            return parent;
        },
        tags: ({ updateParent, tags }) => updateParent ? ["postUpdates"] : tags,
        hidden: ({ updateParent, hidden }) => updateParent ? true : hidden,
        layout: ({ updateParent, layout }) => updateParent ? false : layout,
        permalink: ({ updateParent, permalink }) => updateParent ? false : permalink,
        eleventyImport: ({ updateParent, eleventyImport }) => updateParent ? eleventyImport : {
            ...eleventyImport,
            collections: [...(eleventyImport?.collections || []), "postUpdates"]
        },
        postUpdates: ({ collections, page }) => {
            const input = path.normalize(page.inputPath);
            return (collections.postUpdates || [])
                .filter(item => item.data.updateParent === input)
                .sort((a, b) => b.date - a.date);
        },
        updated: ({ postUpdates, updated }) => {
            const latest = postUpdates[0]?.date;
            return latest && (!updated || latest > toDate(updated)) ? latest : updated;
        }
    }
};
