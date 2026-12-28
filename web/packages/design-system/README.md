# @foldout/design-system

The design tokens for Foldout: color for the light and dark themes, type, spacing,
borders and a few sizes. They are written once in TypeScript, and a stylesheet of
custom properties is made from them.

The package lives inside `web` because that is the folder the site is built from.
It depends on nothing in the site, so it can move to the top of the repository, or
be published, when something else needs it.

## The look

A calm workbench for technical manuals. The light theme is white panels on a pale
grey ground and the dark theme is an instrument panel. They are the same layout with
different colors.

- **A quiet bar.** The site bar and a manual's plate are white in the light theme and
  charcoal in the dark one, with a soft line under them.
- **Ground, then surface.** The page is pale grey (charcoal in the dark theme), and
  content sits on it in white (a lighter charcoal), lifted by a faint shadow.
- **Eased corners and soft lines.** Buttons and fields have an 8px radius, panels and
  tables 10px, and chips are pills. Lines are light grey, never ink.
- **One dark panel.** A page may lead with one feature panel, such as the search on
  the home page. It is dark in both themes.
- **One highlight color.** Amber. It marks the item the reader chose: the selected row,
  that part's callouts on the drawing and the open tab. The one main button of a page
  is ink. Amber is not decoration, and it is not for links or other buttons.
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

## With Tailwind

`theme.css` gives Tailwind the same tokens, so a component written with Tailwind classes takes its
colors, corners and type from here. It is made by `bun run build` from `src/tailwind.ts`.

```css
@import 'tailwindcss/theme.css' layer(theme);
@import 'tailwindcss/utilities.css' layer(utilities);
@import '@foldout/design-system/theme.css';
```

Every color token is a Tailwind color under its own name, such as `bg-surface` or
`text-highlight`. The roles that shadcn-svelte components ask for are mapped as well: `bg-primary`
is the `action` color, `text-muted-foreground` is `muted`, `border-border` is `ruleSoft`. The whole
list is `roles` in `src/tailwind.ts`. The theme only points at the custom properties, so
`tokens.css` must be on the page too.
