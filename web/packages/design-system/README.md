# @foldout/design-system

The design tokens for Foldout: color for the light and dark themes, type, spacing,
borders and a few sizes. They are written once in TypeScript, and a stylesheet of
custom properties is made from them.

The package lives inside `web` because that is the folder the site is built from.
It depends on nothing in the site, so it can move to the top of the repository, or
be published, when something else needs it.

## The look

A technical manual, on screen. The light theme is a drafting sheet and the dark
theme is an instrument panel. They are the same layout with different colors.

- **A housing around the content.** The site bar, a manual's plate, and the top of the
  home and cover pages are graphite in both themes, so the light theme is a white sheet
  in a dark frame. Table heads are a lighter graphite.
- **Ground, then surface.** The page is steel grey (charcoal in the dark theme), and
  content sits on it in white (a lighter charcoal). Nothing floats, so there are no shadows.
- **Square corners and thin lines.** Panels, fields, buttons and tabs have no radius.
  Structure comes from 1px rules, not from fills.
- **One highlight color.** Yellow in the light theme, amber in the dark one. It marks
  the item the reader chose: the selected row and that part's callouts on the drawing.
  It also marks the open place in the housing and, in the light theme, the one main
  button of a page. It is not decoration, and it is not for links or other buttons.
- **What is switched on is filled.** The open sheet or a pressed filter is filled with
  the focus color, which is ink in the light theme and amber in the dark one.
- **Drawings lie on paper.** A figure or a source page is black line work, so its
  sheet stays light in both themes.
- **Mono for anything exact.** Part numbers, manual numbers, NSNs and page numbers
  are in IBM Plex Mono. Everything else is Inter.
- **Labels in small capitals.** Column heads and the line over a heading are 11px,
  uppercase, spaced out, in the muted color.
- **Links are ink.** A link is the text color with an underline.

## Using it

In a stylesheet or a Svelte component, load the properties once and use them:

```ts
import '@foldout/design-system/tokens.css';
```

```css
.panel {
	border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	background: var(--fo-color-surface);
	color: var(--fo-color-ink);
	font: var(--fo-font-size-sm) / var(--fo-line-height-snug) var(--fo-font-sans);
}
```

In TypeScript, `vars` gives the same references and the raw values are there too:

```ts
import { vars, themes, space } from '@foldout/design-system';

vars.color.highlight; // 'var(--fo-color-highlight)', follows the theme
themes.dark.highlight; // '#f2a900'
space[4]; // '1rem'
```

Colors follow the reader's system setting. To fix the theme, put
`data-theme="light"` or `data-theme="dark"` on `<html>` or on any element.

The package names the fonts but does not load them. The site has to serve Inter
(400, 500, 600) and IBM Plex Mono (400, 500), or the system fonts are used.

## The tokens

| Group | Property | Source |
| --- | --- | --- |
| Color | `--fo-color-*` | `src/color.ts`, where each color says what it is for |
| Type | `--fo-font-*`, `--fo-font-size-*`, `--fo-font-weight-*`, `--fo-line-height-*`, `--fo-letter-spacing-*` | `src/scale.ts` |
| Spacing | `--fo-space-*`, on a 4px step | `src/scale.ts` |
| Borders | `--fo-border-width-*`, `--fo-radius-*` | `src/scale.ts` |
| Sizes | `--fo-size-*`: row, control, bar, gutter, measure | `src/scale.ts` |
| Other | `--fo-opacity-*`, `--fo-duration-*` | `src/scale.ts` |

## Changing a token

Edit `src/color.ts` or `src/scale.ts`, then:

```sh
bun run build   # writes tokens.css
bun test
```

`tokens.css` is committed. A test fails when it does not match the source, and
another holds every pair of text and background in `textPairs` to a contrast of
4.5 to 1 in both themes.
