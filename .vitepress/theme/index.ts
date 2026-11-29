import DefaultTheme from 'vitepress/theme-without-fonts';
import { h } from 'vue';
import '@fontsource/doto/900.css';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import '@fontsource/geist-mono/600.css';
// The app's own design system, the same files the app loads (docs/design-system.md shows them).
import '../../src/client/tokens.css';
import '../../src/client/primitives.css';
import '../../src/client/shadcn.css';
import './custom.css';
import LiverySwitch from './LiverySwitch.vue';
import NavVersion from './NavVersion.vue';
import PropellantMock from './landing/PropellantMock.vue';
import RoomMock from './landing/RoomMock.vue';
import { BUTTON_CLASS, CHECKBOX_CLASS, CHIP_CLASS, INPUT_CLASS, RADIO_CLASS, SELECT_CLASS, SWITCH_CLASS, TEXTAREA_FIELD_CLASS } from '../../src/shared/controls.js';

/** The look of src/client/ui's Button, Badge and controls, for the mocks and pages: `:class="$ui.button"` beside a key's class, as the app's components draw them. */
const UI = { button: BUTTON_CLASS, badge: CHIP_CLASS, input: INPUT_CLASS, select: SELECT_CLASS, textarea: TEXTAREA_FIELD_CLASS, checkbox: CHECKBOX_CLASS, radio: RADIO_CLASS, switch: SWITCH_CLASS };

declare module 'vue' {
  interface ComponentCustomProperties {
    $ui: typeof UI;
  }
}

export default {
  extends: DefaultTheme,
  // The landing's room pieces, for a doc page to open with (docs/features/propellant.md, docs/guide/getting-started.md).
  enhanceApp: ({ app }: { app: import('vue').App }) => {
    app.config.globalProperties.$ui = UI;
    app.component('PropellantMock', PropellantMock);
    app.component('RoomMock', RoomMock);
    // Every page's own piece of the room: theme/mocks/<Name>.vue is <Name> in any page.
    for (const [path, mod] of Object.entries(import.meta.glob<{ default: import('vue').Component }>('./mocks/*.vue', { eager: true })))
      app.component(path.slice(8, -4), mod.default);
  },
  // The livery key: in the top bar from 768 px, in the menu screen below it.
  Layout: () => h(DefaultTheme.Layout, null, { 'nav-bar-content-after': () => h(LiverySwitch), 'nav-screen-content-after': () => h(LiverySwitch), 'nav-bar-title-after': () => h(NavVersion) }),
};
