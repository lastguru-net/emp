---
layout: page.njk
sharer: false
eleventyExcludeFromCollections: true
permalink: /profile/
eleventyComputed:
    title: "{{ sitestrings[siteconfig.lang].profile_title }}"
meta:
    robots:
        value: noindex,nofollow
---

## Try the profile fields

This is a demo profile, not your account. Try editing the display name or bio and watch the character counts change. Nothing you enter here is submitted or saved.

:::emp-form
[
  {"type":"text", "name":"display_name", "label":"Display name", "required":true, "maxlength":40, "placeholder":"Choose a display name"},
  {"type":"email", "name":"email", "label":"Demo email (read-only)", "default":"reader@example.org", "readOnly":true},
  {"type":"textarea", "name":"bio", "label":"Short bio", "maxlength":160, "placeholder":"Introduce yourself in a sentence"},
  {"type":"checkbox", "name":"show_bio", "label":"Show my bio on my profile", "default":true},
  {"type":"radio", "name":"visibility", "label":"Profile visibility", "options":[{"value":"private","label":"Only me"},{"value":"public","label":"Everyone"}], "default":"private"},
  {"type":"select", "name":"language", "label":"Preferred language", "options":[{"value":"en","label":"English"},{"value":"lv","label":"Latviešu"}], "default":"en"},
  {"type":"note", "text":"The two buttons are examples only; neither runs an action on this demo page."},
  {"type":"button", "name":"preview", "label":"Preview", "variant":"primary"},
  {"type":"button", "name":"save", "label":"Save"}
]
:::
