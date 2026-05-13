# YouTube Clipper

Chrome extension to record short clips from YouTube videos directly in the player.

- Record clips in **WebP** (screenshot), **GIF** (animation), or **WebM** (video)
- To choose format hover capture button
- Debug UI toggle (right-click the record button)

<video src="https://github.com/Be1zebub/Youtube-clipper/raw/refs/heads/master/demo.mp4" controls></video>

## Installation

1. Clone or download this repo
2. Open `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the project folder

## Usage

1. Open any YouTube video
2. Click the record button in the player controls
3. Hover over the button to select format (WebP/GIF/WebM)
4. Click again to stop recording
5. Choose where to save the file

**Right-click the record button** to toggle debug UI visibility.

## Formats

- **WebP** — instant screenshot
- **GIF** — animated recording (auto-scaled to max 800px, 150ms frame delay - for faster rendering & smaller file size)
- **WebM** — real-time video recording

## Deps used

- [gif.js](https://github.com/jnordberg/gif.js) for GIF encoding
- [toastify-js](https://github.com/apvarun/toastify-js) for progress notifications
- [debugmode](https://github.com/ggoodkey/debugmode) for debug overlay

## License

MIT
