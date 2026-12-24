# Media reading and writing dependency

Xroga uses the unmodified [mediabunny v1.66.8 npm package](https://www.npmjs.com/package/mediabunny/v/1.66.8), licensed under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). The version is pinned in both relevant npm locks and the licence is included in the package. MPL-2.0 covers its own files: if one of them is ever changed, that changed file must be published under the same licence. Xroga's own files are not affected.

It is loaded only when a person asks for a file to be made, and runs in their browser. No media is sent to its maintainer or to any service.
