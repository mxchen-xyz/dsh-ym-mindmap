# Third-party notices

This plugin downloads a static editor runtime derived from
[jgraph/drawio](https://github.com/jgraph/drawio), version **v33.0.2**, on first
use. The archive (`draw.war`, sha256 `dc0f260e0b5552407a9f41713947e3c0a900b1b4af8c7a657b4e978c062a959c`)
is fetched from the user-provided mirror
`https://gitee.com/ym0609/drawio` (fallback: the official GitHub release and
ghproxy mirrors), verified against the pinned digest, and unpacked under
`~/.dsh/storages/dsh-ym-mindmap/webapp`. It is not distributed inside this
package.

The draw.io source code is licensed under Apache License 2.0. Its icon sets,
stencil libraries, templates, and third-party assets retain the terms and
notices documented by the upstream project. This plugin does not claim
affiliation with or endorsement by draw.io Ltd or draw.io AG.

Only the local editor runtime and basic shape resources are used. Cloud
storage integrations, online search, server-side export, and vendor template
libraries are not enabled by this plugin.
