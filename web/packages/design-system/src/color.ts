/**
 * Color, by what it is for. Every name has a value in both themes.
 *
 * The light theme is the drafting sheet in a steel housing: a grey ground, white for content,
 * graphite ink, and graphite around it. The dark theme is the instrument panel: charcoal, warm white text and amber.
 * Each has one highlight color, and it means: this is the item you chose. In the light
 * theme it is also the main button of a page.
 */
export const colorNames = [
	'ground',
	'surface',
	'sunken',
	'paper',
	'onPaper',
	'ink',
	'muted',
	'rule',
	'ruleSoft',
	'edge',
	'frame',
	'highlight',
	'onHighlight',
	'highlightSoft',
	'focus',
	'danger',
	'dangerSoft',
	'caution',
	'cautionSoft',
	'chrome',
	'onChrome',
	'chromeMuted',
	'chromeRule',
	'chromeField',
	'band',
	'onBand',
	'action',
	'onAction'
] as const;

export type ColorName = (typeof colorNames)[number];
export type ColorTheme = Readonly<Record<ColorName, string>>;
export type ThemeName = 'light' | 'dark';

/** What each color is for. The README and the tests read this. */
export const colorUse: Readonly<Record<ColorName, string>> = {
	ground: 'The page behind everything.',
	surface: 'Content that sits on the ground: a panel, a table, a card, a field.',
	sunken: 'A quieter band inside a surface: a table head, a code block, a hovered row.',
	paper: 'The sheet a drawing or a source page lies on. Light in both themes, because the art is black line work.',
	onPaper: 'Line work and labels on paper.',
	ink: 'Text, icons and links.',
	muted: 'Secondary text: labels, counts, hints.',
	rule: 'Borders of panels and fields, and the line under a bar.',
	ruleSoft: 'Lines between rows.',
	edge: 'The outline of a main panel or a control, and the line under the site bar. Ink on the drafting sheet, quiet on the instrument panel.',
	frame: 'The border of the thing in focus on the page, and of a chosen control.',
	highlight: 'The chosen item: a selected row, the callouts of a chosen part.',
	onHighlight: 'Text on the highlight.',
	highlightSoft: 'A match in search results or in text.',
	focus: 'The keyboard focus ring, the line under the active tab, and the fill of a switch that is on, such as the open sheet. Text on it is the ground color.',
	danger: 'A warning notice, and an error.',
	dangerSoft: 'The fill behind a warning notice.',
	caution: 'A caution notice.',
	cautionSoft: 'The fill behind a caution notice.',
	chrome: 'The housing around the content: the site bar, the plate with a manual\'s name, and the top of the home and cover pages. Graphite in the light theme.',
	onChrome: 'Text on the housing.',
	chromeMuted: 'Secondary text on the housing.',
	chromeRule: 'Lines and the edges of controls on the housing.',
	chromeField: 'A field or a button on the housing.',
	band: 'The head of a table.',
	onBand: 'Column names on a table head.',
	action: 'The one main button of a page.',
	onAction: 'Text on the main button.'
};

export const light: ColorTheme = {
	ground: '#dfe2e2',
	surface: '#ffffff',
	sunken: '#eff1f1',
	paper: '#ffffff',
	onPaper: '#1a1c1e',
	ink: '#1a1c1e',
	muted: '#50565b',
	rule: '#a9afb1',
	ruleSoft: '#d5d9d9',
	edge: '#1a1c1e',
	frame: '#1a1c1e',
	highlight: '#f5c400',
	onHighlight: '#1a1c1e',
	highlightSoft: '#fbe9a0',
	focus: '#1a1c1e',
	danger: '#b42318',
	dangerSoft: '#fbecea',
	caution: '#7a5200',
	cautionSoft: '#fbf1d6',
	chrome: '#22262a',
	onChrome: '#f1f2f1',
	chromeMuted: '#a8afb5',
	chromeRule: '#4a5157',
	chromeField: '#30353a',
	band: '#3c434a',
	onBand: '#eceeee',
	action: '#f5c400',
	onAction: '#1a1c1e'
};

export const dark: ColorTheme = {
	ground: '#15171a',
	surface: '#1e2125',
	sunken: '#191b1f',
	paper: '#f3f1ea',
	onPaper: '#1a1c1e',
	ink: '#e8e6e0',
	muted: '#9aa0a6',
	rule: '#34383d',
	ruleSoft: '#2a2e33',
	edge: '#34383d',
	frame: '#5c626a',
	highlight: '#f2a900',
	onHighlight: '#15171a',
	highlightSoft: '#5a4510',
	focus: '#f2a900',
	danger: '#f0877e',
	dangerSoft: '#3a1e1c',
	caution: '#e6b84d',
	cautionSoft: '#33290f',
	chrome: '#15171a',
	onChrome: '#e8e6e0',
	chromeMuted: '#9aa0a6',
	chromeRule: '#34383d',
	chromeField: '#1e2125',
	band: '#191b1f',
	onBand: '#9aa0a6',
	action: '#e8e6e0',
	onAction: '#15171a'
};

export const themes: Readonly<Record<ThemeName, ColorTheme>> = { light, dark };

/**
 * Pairs of text and background that are used together, so must be readable together.
 * The tests hold each to WCAG AA for body text, 4.5 to 1.
 */
export const textPairs: ReadonlyArray<readonly [text: ColorName, background: ColorName]> = [
	['ink', 'ground'],
	['ink', 'surface'],
	['ink', 'sunken'],
	['ink', 'highlightSoft'],
	['ground', 'ink'],
	['ground', 'focus'],
	['muted', 'ground'],
	['muted', 'surface'],
	['muted', 'sunken'],
	['onPaper', 'paper'],
	['onHighlight', 'highlight'],
	['danger', 'surface'],
	['danger', 'dangerSoft'],
	['ink', 'dangerSoft'],
	['caution', 'surface'],
	['caution', 'cautionSoft'],
	['ink', 'cautionSoft'],
	['onChrome', 'chrome'],
	['onChrome', 'chromeField'],
	['chromeMuted', 'chrome'],
	['chromeMuted', 'chromeField'],
	['onBand', 'band'],
	['onAction', 'action']
];
