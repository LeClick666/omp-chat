# Third-party notices

The [MIT license](LICENSE) covers the original OMP Chat code. It does not relicense third-party software, photographs, trademarks or artwork. OMP Chat is an independent client, not an official release of OMP Web, OpenAI, Apple or NASA.

## Packages and downloads

- [OMP Web](https://github.com/ompweb-dev/ompweb) and [Bun](https://github.com/oven-sh/bun) are independently maintained projects. They are not included in the source ZIP. The installer can download their official releases. See the licenses distributed with each project.
- JavaScript dependencies are listed in `package.json` and pinned in `bun.lock`. They are installed separately under their own licenses. In particular, the MIT license for the metadata in [emoji-data](https://github.com/iamcal/emoji-data#image-sources) **does not cover the Apple artwork**. Apple emoji images are copyright Apple Inc. and the data project states they are not licensed for commercial use. Do not redistribute a built bundle or use these images commercially without appropriate rights.
- Product names and provider marks belong to their respective owners. They identify compatible services and do not imply endorsement.

## Provider icons

The local [SVG sprite](src/shared/icons/providers/brands.svg) contains the MIT permission notice and artwork adapted from:

- [Lobe Icons 1.107.0](https://github.com/lobehub/lobe-icons/tree/979a584b5e04a0354532c3ec296092ce57d9a9c9), copyright (c) 2023 LobeHub.
- [Models.dev](https://github.com/anomalyco/models.dev/tree/31ae65c3032e54d9378ddd7dcaa13c6a62bed1de/providers), copyright (c) 2025 models.dev. AI/AND, CoralBricks, GitLab, Hyper, Modal, Modular, NanoGPT, OVHcloud, Refuseless, Sarvam, Scaleway, Umans and Verda.
- [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/2d69dd657e5ef863759e435e42feed3bcbf01dff/ui/lib/ui/static/favicon.svg), copyright (c) 2023-2026 The ggml authors.
- [LiteLLM](https://github.com/BerriAI/litellm/blob/533ae6b095701d91d17b96f4724728146e4f5756/litellm/ui/litellm-dashboard/public/assets/moyai/moyai-favicon.svg), copyright (c) 2023 Berri AI.

## Photography

The image in `assets/photo.webp` is [Earthrise, Apollo 8](https://www.nasa.gov/image-article/apollo-8-earthrise/), photographed by William Anders on December 24, 1968. Image credit: NASA. Cropped and resized for the attachment example. See [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).

## Home background

`src/shared/components/BGEffect` adapts the Faulty Terminal effect from [React Bits](https://github.com/DavidHDev/react-bits). The following [upstream terms](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md) apply to that component, not to the rest of OMP Chat.

### MIT + Commons Clause License Condition v1.0

Copyright (c) 2026 David Haz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software **as part of an application, website, or product**, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

#### Commons Clause Restriction

You may use this Software, including for any commercial purpose, **so long as you do not sell, sublicense, or redistribute the components themselves-whether alone, in a bundle, or as a ported version.**

The same restriction covers the React Bits tools (Background Studio, Texture Lab, Shape Magic, Center Stage, Sound Lab and any tools added later) and the sounds in the sound library. **You may not sell, sublicense, or redistribute the tools or the sounds themselves, or offer the tools or a substantially similar copy of them as a hosted service-whether alone, in a bundle, or as a ported version.**

What you make with the tools is yours to use. You can use exported code, images, videos, and audio files in any personal or commercial application, website, or product, including paid ones. **You may not sell or redistribute the exports on their own, either individually or as the product itself, such as a sound, texture, background, or template pack.**

#### No Warranty

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
