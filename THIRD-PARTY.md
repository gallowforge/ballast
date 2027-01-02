# Third-party notices

Ballast ships the following open-source work inside its build.

| Component                                                                                     | Use                                          | Licence                   |
| --------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------- |
| [Preact](https://preactjs.com)                                                                | Interface islands                            | MIT                       |
| [Astro](https://astro.build)                                                                  | Static build and page transitions            | MIT                       |
| [Tailwind CSS](https://tailwindcss.com)                                                       | The base and utility rules in the stylesheet | MIT                       |
| [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`)                                    | Reading statement PDFs on the device         | Apache-2.0                |
| [Adobe CMap resources](https://github.com/adobe-type-tools/cmap-resources), from `pdfjs-dist` | Text of Chinese, Japanese and Korean PDFs    | BSD-3-Clause              |
| [Newsreader](https://github.com/productiontype/Newsreader)                                    | Figures and headings typeface                | SIL Open Font License 1.1 |
| [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next)       | Interface typeface                           | SIL Open Font License 1.1 |
| [Lucide](https://lucide.dev)                                                                  | Icon shapes, adapted in `src/lib/icons.ts`   | ISC                       |

Preact: Copyright (c) 2015-present Jason Miller. Astro: Copyright (c) 2021 Fred K. Schott. Tailwind CSS: Copyright (c) Tailwind Labs, Inc. All three are used under the MIT licence:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

pdf.js: Copyright 2024 Mozilla Foundation, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). The character maps that come with it: Copyright 1990-2009 Adobe Systems Incorporated. Their licence is beside them in the build, as `cmaps/LICENSE`.

Lucide is ISC-licensed: Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

Newsreader: Copyright 2020 The Newsreader Project Authors. Atkinson Hyperlegible Next: Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors. Both are used under the SIL Open Font License 1.1 and served from the build as self-hosted WOFF2 files.
