<img src="extension/icons/icon128.png" width="72" alt="">

# SkipSenpai

Less intro. More anime. A Chrome and Brave extension for Crunchyroll that:

- **skips intros, recaps and credits** by pressing Crunchyroll's own skip buttons
- **tidies your History page** into one card per anime instead of one per episode

Each part can be turned on or off from the toolbar icon.

![History grouped by anime](store/screenshot-1-history.png)

*The picture uses made-up shows.*

## Install from this folder

1. Open `chrome://extensions` (or `brave://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Reload Crunchyroll.

## How it works

- `extension/page-hook.js` runs inside the page. When the History page asks Crunchyroll for your
  history, it asks for the remaining pages the same way.
- `extension/content.js` draws the grouped History page and presses the skip buttons.
- `extension/skip-rules.js` decides what a skip button skips, in several languages.

Your history stays in your browser: see the [privacy policy](PRIVACY.md).

## Work on it

```sh
npm install
npm test         # runs the extension in Chrome on a fake Crunchyroll
npm run images   # redraws the icons and store pictures
npm run build    # makes dist/skipsenpai-<version>.zip for the store
```

SkipSenpai is an independent project, not affiliated with or endorsed by Crunchyroll.
