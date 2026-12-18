# Changelog

Notable changes to Eleventy Markdown Prime. Released versions link to the [public release notes](https://github.com/lastguru-net/emp/releases); dates are publication dates in UTC.

## [7.2.1](https://github.com/lastguru-net/emp/releases/tag/v7.2.1) - 2026-12-18

Version 7.2.1 adds Markdown form controls and page-specific JavaScript, and lets GitHub and GitLab sign-in finish in another tab.

### Breaking changes

- GitHub sign-in now requires browser support for Web Locks, as GitLab already did. Restart any GitHub or GitLab sign-in that was in progress during the upgrade.
- Check tag and author URLs containing uppercase umlauts or ligatures. With Slugify 4.0.1, the tag `MÜNCHEN` now generates `/muenchen/` instead of `/m-ue-nchen/`. Redirect affected URLs before deploying.
- In custom templates, replace `postAttachments` objects with the original `attachments` path strings (see `post-additions.njk`). Nested updates now use `content/posts/posts.11tydata.js` instead of the `_11ty/post-additions.js` plugin. Read the computed modification date of index, tag and author pages from `updated` instead of `date`.

### Added

- [Markdown form fields](https://emp-starter.lastguru.dev/text-and-typography/#form-fields) with `:::emp-form`: text, email, textarea, checkbox, radio and select controls, character counters, notes and buttons. Controls do not submit or save data on their own.
- A **Profile** link for signed-in users. The starter's `/profile/` page is a public form demo, not an account editor. If your site already uses that URL, adapt or replace `content/utils/profile.md`.
- [Page-specific JavaScript](https://emp-starter.lastguru.dev/getting-started/#page-specific-javascript) for pages and posts. Use `script` to load a local ES module with a source-file hash, and `execute` to run trusted statements once on `DOMContentLoaded`.
- A `sharer` frontmatter override for pages and posts. Use `above`, `below`, `both` or `false` independently of the site-wide setting.

### Changed

- GitHub and GitLab each allow one pending sign-in per site origin across tabs in the same browser profile. A new sign-in replaces the previous attempt, each callback can be used only once, and signing out cancels pending logins across tabs.
- Custom translations can use `authorcard`, `profile_title` and `form_choose_option` for the author directory, profile and dropdown prompt.
- Updated Eleventy from 4.0.0-alpha.10 to 4.0.0-alpha.13, Markdown-it to 15.1.0 and Tailwind CSS to 4.3.5.

### Fixed

- List each author once in the author directory, linking to their first archive page even when their posts span multiple pages. Show author photos as thumbnails and localize the directory heading.
- Treat image-only posts as zero words instead of failing the build when preparing post cards.
- Apply content wrapper spacing only to `div.content`, not other elements with the same class.

## [7.2.0](https://github.com/lastguru-net/emp/releases/tag/v7.2.0) - 2026-10-27

Version 7.2 introduces a built-in optional CMS, and improves the authentication flow.

### Breaking changes

- Omitted authentication scopes now default to GitHub `["repo", "user"]` and GitLab `"api"`, including when CMS is disabled. Existing explicit settings are unchanged. To retain identity-only permissions, set GitHub `scopes: []` or GitLab `scopes: ["read_user"]`. Sessions using the old omitted defaults require a fresh sign-in.

### Added

- Sharing controls can appear above, below or on both sides of post and page content with `features.sharer`. The default is now `"both"`; explicit `true` retains the existing below-body placement.
- Optional Sveltia CMS for GitHub/GitLab site configuration, posts, pages and images, with shared EMP sign-in or standalone login through a token or compatible authenticator. Configure the repository, branch and optional editor path/version in `plugins["sveltia-cms"]`; see [Advanced Setup](https://emp-starter.lastguru.dev/advanced-setup/#content-management).

### Fixed

- Return GitHub/GitLab sign-in to the originating page before token exchange and profile lookup, completing login there without a redundant profile request or homepage reload.
- Serve the generated static 404 page for missing URLs on Cloudflare Workers, retaining the HTTP 404 status.
- Integrate the CMS loading/sign-in page with the site layout and shared sign-in controller; keep the full-browser editor isolated from site styles. Move the admin markup to separate Nunjucks templates and collection definitions to JSON, add missing content fields, and clarify EMP-only session migration and sign-in errors.
- Reloaded JSON5 settings consistently across templates, Markdown and build helpers during development.

## [7.1.0](https://github.com/lastguru-net/emp/releases/tag/v7.1.0) - 2026-10-24

Version 7.1 separates postlist rendering from the homepage layout and improves authentication refresh. Review the configuration, date and custom-template changes before upgrading from 7.0.

### Breaking changes

- Postlist rendering is selected by `siteconfig.pagination.postlist`: `"static"` (default) or `"dynamic"`. Replace `siteelements.features.index: "json"` with `features.index: "postlist"` and `pagination.postlist: "dynamic"`; keep `features.js: true` for dynamic lists.
- `siteelements.features.liveMetricsActions` applies only to full posts. Static list cards now render authored metrics/actions directly; dynamic lists continue to use their JSON response data.
- External JSON publishers must supply prepared, validated URLs and image attributes. Set `external: true` on action links that should open in a new tab; Markdown exports prepare this flag automatically.
- Dates now display and serialize in UTC rather than the build machine's local timezone. Timezone-less datetime strings handled by EMP's date helpers also mean UTC; audit authored `updated` values and any reliance on the build timezone. Explicit offsets preserve the intended instant, but its displayed calendar date can change in UTC.
- Custom static-list templates must pass an explicit rendering context to `postCard` (`{% postCard card, list.context %}`) and the prepared `list` object to `postPagination` (`{{ list | postPagination | safe }}`). The old `postpagination.njk` include and `_11ty/post-card.js`, `assets/js/post-card.js` and `assets/js/postlist.js` modules are removed. Use the shared `postlist.njk` include or adapt custom rendering to the selected extension and shared helpers.

### Added

- Static and dynamic postlist extensions under `extensions/postlist/<name>/`, receiving shared prepared card and pagination data. The selection applies to homepage and archive lists independently of the homepage layout.
- A `js` plugin hook for including JavaScript in the site's existing bundle.

### Changed

- Authentication displays the session's cached identity while revalidating in the background, clears failed display checks without discarding usable credentials, and updates on Back/Forward restoration and cross-tab session changes.
- GitHub and GitLab requests, and GitLab lock waits, have a ten-second timeout without changing token lifetimes. These providers now require browser support for `AbortSignal.timeout()`.
- Shared renderers and selected extension JavaScript are included through `js.njk`, without separate renderer requests or an import map.
- Reorganized setup guides around site-owner tasks, clarified Cloudflare deployment settings, and aligned GitHub/GitLab configuration instructions and optional defaults.
- Updated Eleventy Image to 7.1.1 and HTML Minifier Next to 9.0.1, regenerated the dependency lockfile, and explicitly retained inline JSON minification under the minifier's new defaults.

### Fixed

- GitLab retries a rejected access token once through its refresh grant and coordinates login callbacks with token rotation, avoiding lost sessions or discarded new logins.
- Authentication ignores superseded login and identity responses after logout or replacement, and distinguishes temporary or malformed provider responses from credential rejection.
- Empty list homepages are generated in both modes, and archive list styles load with a full-post homepage.
- Bundle hashes include extension JavaScript and postlist templates; Tailwind scans postlist extension templates, and static renderer edits reload during development.

## [7.0.0](https://github.com/lastguru-net/emp/releases/tag/v7.0.0) - 2026-10-17

Version 7.0 brings a pluggable extension architecture, optional sign-in, richer posts and JSON-backed lists. Configuration has been reorganized to support these features; review the breaking changes below before upgrading.

### Breaking changes

Configuration paths below refer to files in `content/_data/`.

- Moved `siteelements.fonts` to `siteconfig.plugins["google-fonts"]`. Move the whole object; `local`, `swap`, font families and weights keep their existing meanings.
- Moved `siteelements.features.syntaxHighlighting` to `siteconfig.plugins["syntax-highlighting"]`. Use `true` to enable or `false` to disable. Disabling now turns off both highlighting and its CSS, rather than just the CSS.
- Replaced `siteconfig.pixels` with plugin configuration:
  - `pixels.googleTag` -> `plugins.google.tagId`.
  - `pixels.fbApp` -> `plugins.meta.appId`.
  - `pixels.fbPixel` -> `plugins.meta.pixelId`.
- Moved feed content and link settings from `siteelements.features` to `siteelements.feeds`:
  - `rssFeed` -> `rss`.
  - `atomFeed` -> `atom`.
  - `jsonFeed` -> `json`.
  - `feedFullContent` -> `fullContent`.
  - `rssInFooter` keeps its name in the new section.
- Changed `siteelements.features.postproperties` to default to `"below"` the post image. `true` also means `"below"`; use `"above"` to retain the previous placement, or `false` to hide properties.
- Changed the excerpt shortcode `{% getExcerpt post %}` to a filter `{{ post | getExcerpt }}`.
- Removed `jsonEscape`. Replace `"{{ value | jsonEscape | safe }}"` with `{{ value | jsonScript | safe }}`, without surrounding quotes.

### Added

- Configured plugins and authentication providers load from `extensions/plugins/<name>/index.js` and `extensions/authentication/<name>/index.js`, without registration lists. Plugins can provide build setup, HTML and CSS hooks; Google Fonts, syntax highlighting, Google Tag and Meta settings use this system.
- Optional sidebar user menu with GitLab and GitHub sign-in, session restoration and sign-out, plus a local test provider. GitHub authentication includes a Cloudflare Worker code-exchange handler.
- Local-file post attachments and dated Markdown updates below the parent post, with updates shown newest first. Updates advance the parent's modification date; attachments and updates stay out of feed bodies, search text and reading counts.
- Frontmatter-defined post decorations: badges, metrics, progress bars and action links/buttons.
- JSON-backed home, tag and author post lists with browser pagination and history navigation, plus optional JSON-loaded metrics/actions. `siteconfig.jsonReadPrefix` supports a separate JSON read source.
- Optional top-bar logo and footer placement for site social links.

### Changed

- Replaced the search overlay with a native dialog and shared user-menu styling.

### Fixed

- Preserved deployment subpaths from `siteconfig.url` in generated links, optimized images, metadata, feeds and search results.
- Corrected JSON-LD, JSON Feed and webmanifest serialization for special characters and image URLs.
- Preserved inline words and decoded HTML entities in excerpts and search text; preserved authored whitespace around inline code in production HTML.
- Prevented overlapping search openings from registering duplicate input handlers.
- Corrected URL encoding in sharing links and feedback timing for repeated clipboard actions.
- Corrected active navigation matching and initialized the dynamic top bar correctly on already-scrolled pages.
- Fixed asset-cache invalidation across rebuilds and honored the configured output directory for generated images and fonts.

## [6.3.0](https://github.com/lastguru-net/emp/releases/tag/v6.3.0) - 2026-09-05

### Changed

- Upgraded Eleventy (Build Awesome) to version 4.

## [6.2.13](https://github.com/lastguru-net/emp/releases/tag/v6.2.13) - 2026-09-03

### Fixed

- Fixed accessibility issues.

## [6.2.12](https://github.com/lastguru-net/emp/releases/tag/v6.2.12) - 2026-08-31

### Added

- Added copy controls to code blocks.

### Fixed

- Corrected feed dates to reflect the last modification date.

## [6.2.11](https://github.com/lastguru-net/emp/releases/tag/v6.2.11) - 2026-08-30

### Fixed

- Fixed styling inconsistencies.
- Fixed the share button.

## [6.2.10](https://github.com/lastguru-net/emp/releases/tag/v6.2.10) - 2026-08-29

### Added

- Added code block headers.

## [6.2.9](https://github.com/lastguru-net/emp/releases/tag/v6.2.9) - 2026-08-26

### Added

- Added deterministic tests.

### Changed

- Updated dependencies.
- Required Node.js 24 or newer.
- Replaced direct Luxon usage with compatible native APIs and `Intl` localization.
- Improved search accessibility.
- Standardized URL generation.

## [6.2.8](https://github.com/lastguru-net/emp/releases/tag/v6.2.8) - 2026-06-11

### Changed

- Updated dependencies.
- Cleaned up Unicode punctuation.

### Fixed

- Corrected the Pages CMS schema.

## [6.2.7](https://github.com/lastguru-net/emp/releases/tag/v6.2.7) - 2026-05-24

### Changed

- Updated dependencies.

## [6.2.6](https://github.com/lastguru-net/emp/releases/tag/v6.2.6) - 2026-04-25

### Changed

- Updated dependencies.

## [6.2.5](https://github.com/lastguru-net/emp/releases/tag/v6.2.5) - 2026-03-01

### Added

- Added an option to download Google Fonts at build time and serve them locally.

### Changed

- Optimized the code and improved collection generation.
- Slugified tag links.

## [6.2.4](https://github.com/lastguru-net/emp/releases/tag/v6.2.4) - 2026-02-25

### Fixed

- Fixed mobile scrolling so the dynamic viewport works correctly.
- Fixed minor CSS issues.

## [6.2.3](https://github.com/lastguru-net/emp/releases/tag/v6.2.3) - 2026-02-25

### Changed

- Improved search index generation.

### Fixed

- Fixed excerpt generation.

## [6.2.2](https://github.com/lastguru-net/emp/releases/tag/v6.2.2) - 2026-02-24

### Changed

- Added and revised comments for clarity.
- Refactored templates and JavaScript for clarity.

## [6.2.1](https://github.com/lastguru-net/emp/releases/tag/v6.2.1) - 2026-02-24

### Changed

- Standardized spacing, indentation, syntax and code style.

## [6.2.0](https://github.com/lastguru-net/emp/releases/tag/v6.2.0) - 2026-02-24

### Added

- Added full-text, in-memory search using MiniSearch.

## [6.1.4](https://github.com/lastguru-net/emp/releases/tag/v6.1.4) - 2026-02-10

### Changed

- Removed synchronous file access.

## [6.1.3](https://github.com/lastguru-net/emp/releases/tag/v6.1.3) - 2026-02-09

### Added

- Added an option to place the RSS icon in the footer.
- Added support for overriding post thumbnails in post lists.

### Changed

- Improved low-quality image placeholder (LQIP) generation.

## [6.1.2](https://github.com/lastguru-net/emp/releases/tag/v6.1.2) - 2026-02-08

### Changed

- Integrated Tailwind CSS generation directly into Eleventy, eliminating the separate CLI module.

## [6.1.1](https://github.com/lastguru-net/emp/releases/tag/v6.1.1) - 2026-02-07

### Changed

- Renamed CSS build files.

## [6.1.0](https://github.com/lastguru-net/emp/releases/tag/v6.1.0) - 2026-02-07

### Added

- Added a swipe-left gesture to close the sidebar on mobile devices.
- Added optional initial-letter styling for the first paragraph.

### Changed

- Split CSS and JavaScript by feature and bundled them through Eleventy, excluding styles and scripts for disabled features.

### Removed

- Removed esbuild; Eleventy now handles JavaScript bundling.

## [6.0.3](https://github.com/lastguru-net/emp/releases/tag/v6.0.3) - 2025-12-28

### Changed

- Switched CSS minification to Lightning CSS, included with Tailwind CSS 4.

### Removed

- Removed PostCSS and cssnano, eliminating more than 80 dependencies.

## [6.0.2](https://github.com/lastguru-net/emp/releases/tag/v6.0.2) - 2025-12-28

### Changed

- Refined HTML minification.
- Reworked HTML transforms to use Eleventy's internal PostHTML processing.

## [6.0.1](https://github.com/lastguru-net/emp/releases/tag/v6.0.1) - 2025-12-25

### Fixed

- Replaced the HTML minification library to address WhatsApp and Signal link preview issues.

## [6.0.0](https://github.com/lastguru-net/emp/releases/tag/v6.0.0) - 2025-12-23

### Fixed

- Fixed miscellaneous styling issues.

## [5.5.4](https://github.com/lastguru-net/emp/releases/tag/v5.5.4) - 2025-12-23

### Fixed

- Fixed dark-mode styling on the 404 page.

## [5.5.3](https://github.com/lastguru-net/emp/releases/tag/v5.5.3) - 2025-12-22

### Fixed

- Fixed styling issues, primarily in pagination.

## [5.5.2](https://github.com/lastguru-net/emp/releases/tag/v5.5.2) - 2025-12-21

### Added

- Added optional low-quality image placeholder (LQIP) generation.
- Added support for hiding posts from indexes before publication.
- Added initial Pages CMS configuration for creating and editing content in a browser.

### Changed

- Improved pagination and its configuration.

## [5.5.1](https://github.com/lastguru-net/emp/releases/tag/v5.5.1) - 2025-12-08

### Changed

- Adjusted CSS colors.

## [5.5.0](https://github.com/lastguru-net/emp/releases/tag/v5.5.0) - 2025-12-08

### Added

- Added dark mode and an optional light/dark mode toggle.
- Added localized site strings, with the language selected in configuration.

## [5.4.3](https://github.com/lastguru-net/emp/releases/tag/v5.4.3) - 2025-12-05

### Changed

- Moved color definitions from the main stylesheet to the theme file and made all colors semantic.

## [5.4.2](https://github.com/lastguru-net/emp/releases/tag/v5.4.2) - 2025-12-05

### Added

- Added support for pinning posts at the top of post lists.
- Added customizable tag icons.

## [5.4.1](https://github.com/lastguru-net/emp/releases/tag/v5.4.1) - 2025-12-04

### Added

- Added an option to round the sidebar image.

### Changed

- Improved image compression.

## [5.4.0](https://github.com/lastguru-net/emp/releases/tag/v5.4.0) - 2025-11-04

### Changed

- Improved embedded Google Fonts `@font-face` CSS.
- Improved responsiveness of thumbnails and the site logo.

### Fixed

- Fixed responsiveness of larger images.
- Corrected the minification configuration.

## [5.3.1](https://github.com/lastguru-net/emp/releases/tag/v5.3.1) - 2025-10-22

### Changed

- Embedded Google Fonts `@font-face` CSS for faster loading.
- Reduced the size of some icons.
- Applied PageSpeed optimizations.

## [5.3.0](https://github.com/lastguru-net/emp/releases/tag/v5.3.0) - 2025-10-08

### Added

- Added RSS, Atom and JSON feeds.

### Changed

- Reworked minification to cover all generated output.
- Changed and reduced dependencies for faster builds.

## [5.2.0](https://github.com/lastguru-net/emp/releases/tag/v5.2.0) - 2025-10-05

### Added

- Added a "Powered by" link to the footer.

### Changed

- Converted configuration files to JSON5 for readability.
- Moved some settings from `siteconfig.js` to `siteelements.json5`.
- Improved documentation.

## [5.1.1](https://github.com/lastguru-net/emp/releases/tag/v5.1.1) - 2025-10-01

### Added

- Added a "Powered by" link to the footer.

### Changed

- Updated the header and sample images.
- Updated dependencies.

## [5.1.0](https://github.com/lastguru-net/emp/releases/tag/v5.1.0) - 2025-09-12

### Added

- Added a new 404 page.

### Changed

- Migrated from Rollup to esbuild.
- Updated dependencies.

### Removed

- Removed accidentally included content.

## [5.0.0](https://github.com/lastguru-net/emp/releases/tag/v5.0.0) - 2025-08-20

### Added

- Initial public release.
