# excalidraw-export (vendored)

These files come from [`@moona3k/excalidraw-export`](https://github.com/moona3k/excalidraw-export) 0.2.1 by moona3k, under the MIT License.

The server uses them to render `.excalidraw` drawings to SVG. The renderer uses roughjs for the hand-drawn look and embeds the Virgil font.

## Why vendored

The package entry point (`src/index.js`) imports `@resvg/resvg-js`, a native PNG library that this app doesn't need. The package `exports` field blocks imports of `src/renderer.js` directly. So only these files are copied:

- `src/renderer.js`, `src/shapes.js`, `src/utils.js` and `src/fonts.js`: unchanged.
- `fonts/Virgil-Regular.woff2`: the Excalidraw hand-drawn font, under the SIL Open Font License 1.1.

## Updating

1. Download the new package version.
2. Copy the four `src` files and the `fonts` folder over these copies.
3. Preview a few drawings in the app.

## MIT License

Copyright (c) moona3k

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
