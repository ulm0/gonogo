/**
 * The class lists of the form controls: Tailwind utilities over the Livery tokens (src/client/shadcn.css). One source for the React
 * components (src/client/ui: input, native-select, textarea, checkbox) and the pages the server writes itself (authpage.ts, roomspage.ts),
 * which load the client's built stylesheet. Native elements in the Instrument's sizes: 46 px fields, 22 px boxes, a 44 x 26 switch,
 * checked in --go-ink with the mark in --key (CONTROL_PAIRS).
 */

/** What a text field, a select and a field's text area share. */
const FIELD = 'w-full min-w-0 rounded-sm border border-[var(--field-edge)] bg-secondary px-3.5 font-sans text-[14px] text-foreground placeholder:text-muted-foreground placeholder:opacity-100 aria-invalid:border-2 aria-invalid:border-[var(--nogo)] data-fit:w-auto';

/** A check box, a radio and a switch: a native input drawn by its ::after. On a touch screen a ::before widens the target to 44 px; the drawn box stays. */
const BOX = 'relative m-0 flex-none cursor-pointer appearance-none border-2 border-muted-foreground bg-secondary after:absolute after:opacity-0 checked:border-[var(--go-ink)] checked:bg-[var(--go-ink)] checked:after:opacity-100 disabled:cursor-default disabled:opacity-60 forced-colors:checked:border-[Highlight] forced-colors:checked:bg-[Highlight] forced-colors:checked:forced-color-adjust-none';
const WIDE_BOX = 'pointer-coarse:before:absolute pointer-coarse:before:-inset-[13px]';

export const INPUT_CLASS = `${FIELD} h-[46px] read-only:bg-muted read-only:text-muted-foreground`;
/** The chevron is a background in --text-2 (4.5:1 or better on --key), so the select stays one element. */
export const SELECT_CLASS = `${FIELD} h-[46px] cursor-pointer appearance-none bg-[image:linear-gradient(45deg,transparent_50%,var(--text-2)_50%),linear-gradient(135deg,var(--text-2)_50%,transparent_50%)] bg-[size:6px_6px] bg-[position:calc(100%-20px)_50%,calc(100%-14px)_50%] bg-no-repeat pr-10 disabled:cursor-default disabled:opacity-60 forced-colors:bg-[Field] forced-colors:bg-[image:linear-gradient(45deg,transparent_50%,CanvasText_50%),linear-gradient(135deg,CanvasText_50%,transparent_50%)]`;
export const TEXTAREA_FIELD_CLASS = `${FIELD} resize-y py-3 font-mono text-[12.5px] leading-[1.5]`;
export const CHECKBOX_CLASS = `${BOX} ${WIDE_BOX} size-[22px] rounded-[5px] after:top-[3px] after:left-[3px] after:h-[5px] after:w-[11px] after:-rotate-45 after:border-0 after:border-b-[3px] after:border-l-[3px] after:border-solid after:border-secondary indeterminate:after:top-[7px] indeterminate:after:h-0 indeterminate:after:w-[10px] indeterminate:after:rotate-0 indeterminate:after:border-l-0 indeterminate:after:opacity-100 forced-colors:checked:after:border-[Canvas]`;
export const RADIO_CLASS = `${BOX} ${WIDE_BOX} size-[22px] rounded-full after:inset-[3px] after:rounded-full after:bg-secondary forced-colors:after:bg-[CanvasText] forced-colors:checked:after:bg-[Canvas]`;
export const SWITCH_CLASS = `${BOX} pointer-coarse:before:absolute pointer-coarse:before:-inset-x-0.5 pointer-coarse:before:-inset-y-[11px] h-[26px] w-11 rounded-[13px] bg-muted after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-muted-foreground after:opacity-100 after:transition-transform after:duration-150 checked:after:translate-x-[18px] checked:after:bg-secondary forced-colors:after:bg-[CanvasText] forced-colors:checked:after:bg-[Canvas]`;

/**
 * A key (the Instrument's button): mono capitals on --key, a 3 px bottom edge that a press flattens. The caller says what kind it is with the
 * data attributes it had as a .btn: data-kind (primary, quiet, danger, plain, readout), data-size="big" and data-shape="round".
 * The raised key is for what acts (a primary, GO and NO-GO, what changes state); `plain` is flat, in the words of the page and in sentence
 * case, for what only opens or copies (Open files, Copy, Mark read); `readout` is a flat window on a value that opens its panel (the status strip).
 */
export const BUTTON_CLASS = [
  'inline-flex min-h-11 cursor-pointer appearance-none items-center justify-center gap-2 rounded-sm border border-b-[3px] border-border bg-secondary px-4 font-mono text-[12px] leading-[normal] tracking-[0.06em] text-foreground uppercase no-underline',
  'active:not-disabled:not-aria-disabled:not-data-[kind=plain]:not-data-[kind=readout]:translate-y-[2px] active:not-disabled:not-aria-disabled:border-b',
  // a kind colours a key only while it can be used: a disabled key looks the same whatever its kind (the rules below)
  'data-[kind=primary]:not-disabled:not-aria-disabled:border-foreground data-[kind=primary]:not-disabled:not-aria-disabled:bg-foreground data-[kind=primary]:not-disabled:not-aria-disabled:text-card',
  'data-[kind=quiet]:not-disabled:not-aria-disabled:text-[var(--text-2)]',
  'data-[kind=danger]:not-disabled:not-aria-disabled:text-destructive-foreground',
  'data-[kind=plain]:border-b data-[kind=plain]:bg-transparent data-[kind=plain]:px-3.5 data-[kind=plain]:font-sans data-[kind=plain]:text-[13px] data-[kind=plain]:font-medium data-[kind=plain]:tracking-normal data-[kind=plain]:normal-case data-[kind=plain]:not-disabled:not-aria-disabled:text-[var(--text-2)] data-[kind=plain]:not-disabled:not-aria-disabled:hover:bg-secondary',
  'data-[kind=readout]:border-b data-[kind=readout]:bg-card data-[kind=readout]:px-3 data-[kind=readout]:not-disabled:not-aria-disabled:hover:bg-secondary',
  'data-[size=big]:min-h-14 data-[size=big]:rounded-lg data-[size=big]:not-active:not-disabled:not-aria-disabled:border-b-4 data-[size=big]:text-[13px] data-[size=big]:font-semibold',
  'data-[shape=round]:w-11 data-[shape=round]:rounded-full data-[shape=round]:p-0 data-[shape=round]:text-[16px]',
  // disabled (cannot be used) and aria-disabled (busy: it keeps the keyboard focus) look the same: solid, flat and dimmed (a dashed line is an open seat)
  'disabled:border-b disabled:border-border disabled:bg-transparent disabled:text-muted-foreground disabled:cursor-not-allowed',
  'aria-disabled:border-b aria-disabled:border-border aria-disabled:bg-transparent aria-disabled:text-muted-foreground aria-disabled:cursor-not-allowed',
  // a raised key that goes flat loses 2 px of its bottom edge: it gets them back as padding, so its label stays on the line of the keys beside it
  'disabled:not-data-[kind=plain]:not-data-[kind=readout]:pb-0.5 aria-disabled:not-data-[kind=plain]:not-data-[kind=readout]:pb-0.5',
].join(' ');

/** A chip: a status in a few letters, mono capitals in a pill. The caller gives its tone as data-tone (lit, amber, go, nogo, quiet, ink). */
export const CHIP_CLASS = [
  'inline-block rounded-full border border-transparent px-2 py-[3px] font-mono text-[12px] font-medium tracking-[0.06em] whitespace-nowrap uppercase',
  'data-[tone=lit]:border-[var(--work)] data-[tone=lit]:text-[var(--work)]',
  'data-[tone=amber]:bg-accent data-[tone=amber]:text-accent-foreground',
  'data-[tone=go]:bg-[var(--go-tint)] data-[tone=go]:text-[var(--go-ink)]',
  'data-[tone=nogo]:bg-destructive data-[tone=nogo]:text-destructive-foreground',
  'data-[tone=quiet]:border-border data-[tone=quiet]:text-muted-foreground',
  'data-[tone=ink]:bg-foreground data-[tone=ink]:text-card',
].join(' ');

/*
 * The top bar, shared by the app and the pages the server writes (the rooms list, the login): the classes the bar's elements had in
 * shell.css, as utilities. The first class of each list is the name a test or a script finds the element by.
 * Under 700 px the bar is a phone's (smaller logo, tighter), from 700 to 999 px a little tighter, and up to 1399 px its keys give back 6 px of padding.
 */
export const TOPBAR_CLASS = [
  'topbar flex min-h-16 flex-wrap items-center gap-2 px-6 pt-5 pb-0',
  'min-[700px]:max-[999px]:px-5 min-[700px]:max-[999px]:pt-4',
  'max-[699px]:min-h-[52px] max-[699px]:gap-1 max-[699px]:pt-1 max-[699px]:pr-2 max-[699px]:pb-1 max-[699px]:pl-2.5 max-[699px]:[&_[data-slot=button]]:px-1.5 max-[699px]:[&_[data-slot=button]]:tracking-[0.02em]',
  'min-[700px]:max-[1399px]:[&_[data-slot=button]]:px-2.5 [&_[data-slot=badge]]:ml-0.5',
].join(' ');
/** The logo's heading and the logo: the picture keeps its own colours, turned on a dark livery (light and dark swap, the hues stay) so the word still reads. */
export const MARK_CLASS = 'mark m-0 flex items-center gap-2.5';
export const MARK_NAME_CLASS = 'mark-name block h-[26px] w-auto max-[699px]:h-[18px] [:root[data-scheme=dark]_&]:invert [:root[data-scheme=dark]_&]:hue-rotate-180';
/** The word by the logo (ROOMS): a phone has no room for it. */
export const MARK_UNIT_CLASS = 'max-[699px]:hidden';
/** The running version by the logo, small and mono, a link to the changelog. */
export const TOPBAR_VERSION_CLASS = 'inline-flex flex-none items-baseline gap-1.5 font-mono text-[12px] leading-[1.4]';
export const VERSION_MARK_CLASS = 'version-mark cursor-pointer border-0 bg-transparent px-0.5 [font:inherit] text-[var(--text-2)] no-underline hover:underline focus-visible:underline';
/** The space between the left and the right of a bar. */
export const GROW_CLASS = 'grow';
