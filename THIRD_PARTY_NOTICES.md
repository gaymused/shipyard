# Third-party notices

## EthereumJS proof verification

The internal native faucet checkpoint verifier uses the unmodified
`@ethereumjs/mpt` 10.1.3 package, with its EthereumJS RLP and utility dependencies.
These packages are licensed under the Mozilla Public License 2.0. Their source
and upstream notices remain available through the distributed dependencies and
the [EthereumJS monorepo](https://github.com/ethereumjs/ethereumjs-monorepo).
The Shipyard MIT license does not replace their upstream license. The verifier
does not modify or vendor their implementation files.

## Product typography

Inter is used for the interface and social images. The hero heading retains
Space Grotesk and Instrument Serif, with their existing font licenses. Commit Mono is used for code
and selected technical labels. Both are distributed under the SIL Open Font
License 1.1. Copyright and license texts are included in
[`public/fonts/inter-OFL.txt`](public/fonts/inter-OFL.txt) and
[`public/fonts/commit-mono-OFL.txt`](public/fonts/commit-mono-OFL.txt).

The interface uses Lucide icons from the existing `lucide-react` dependency.
Shipyard retains its own name, content, and application workflows.

## Reown AppKit

Portions © 2025 Reown, Inc. All Rights Reserved

The standard wallet connection interface uses Reown AppKit and its Wagmi adapter.
The Reown Community License Agreement is supplied unchanged at
[`public/licenses/reown-community-license.txt`](public/licenses/reown-community-license.txt).
The upstream interface retains its branding. The license includes usage conditions
and commercial thresholds; review the supplied agreement and current provider
terms before production growth or changes to the integration. The Shipyard MIT
license does not replace the Reown license.

## LZ-String

The bounded shared-source decoder in `lib/genlayer/shared-source.ts` adapts the
LZ-String URI decompression algorithm.

Copyright (c) 2013 Pieroxy

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
