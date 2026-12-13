# Typography preferences

The landing page's bottom console and the application's Settings page share personal font and text-size controls. Inter at 100% is the default and preserves the existing text metrics. Available alternatives are Space Grotesk, the device's system sans-serif, and Georgia. All font files used by the site are served locally; system fonts use the device's installed typefaces.

Each font retains its own size between 90% and 125%, in 5% increments. Preferences are saved in this browser under `shipyard:typography` and apply across navigation and reloads. Changes in another tab are synchronized. The landing console's Reset button restores both field defaults and typography. Reset type in Settings restores Inter and resets every saved size to 100%. Storage restrictions do not prevent controls from working in the current tab.

The hero's complete typography is excluded, including its title, description, labels, and actions. PNG export has been removed and the remaining controls share one compact horizontal row. Code remains monospaced. Font-size changes affect text metrics rather than zooming the entire interface. The typography controls themselves stay at a stable size so they remain usable while changing the page.

`lib/typography.ts` validates saved preferences and supplies the pre-paint bootstrap without importing client modules into the document head. The provider applies the same validation after hydration. CSS sizes use `--sy-text-scale`, including Tailwind text utilities. Future text styles should use this scale for explicit sizes; relative `em` sizes inherit it and must not be multiplied twice.

The Real screens section has been removed from the landing page at the owner's request. Its screenshot files remain available as historical design assets and are no longer loaded by the landing page.
