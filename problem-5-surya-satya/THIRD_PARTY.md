# Components and AI disclosure

The original application uses Python 3.12 (PSF licence), HTML, CSS, JavaScript,
system fonts and hand-authored SVG. It has no CDN, analytics or remote inference
dependency. Dependencies are installed separately and retain their licences.
The following declarations reflect the installed Python distributions.

| Direct dependency | Version | Licence | Use |
| --- | --- | --- | --- |
| CatBoost | 1.2.8 | Apache-2.0 | Quantile and median regression |
| NumPy | 2.2.6 | BSD-3-Clause | Numerical operations |
| pandas | 2.3.3 | BSD-3-Clause | Bill and calendar features |
| PyArrow | 21.0.0 | Apache-2.0 | Parquet input |
| FastAPI | 0.121.3 | MIT | Local HTTP application |
| Pydantic | 2.12.4 | MIT | Input validation |
| Uvicorn | 0.38.0 | BSD-3-Clause | Local server |
| HTTPX | 0.28.1 | BSD-3-Clause | API tests |
| pytest | 9.0.1 | MIT | Test suite |

## Indirect packages in the tested environment

- MIT covers annotated-doc, annotated-types, AnyIO, fonttools, graphviz, h11, iniconfig, narwhals, Plotly, pluggy, pydantic-core, pyparsing, pytz, six and typing-inspection.
- BSD licences cover Click, colorama, contourpy, cycler, httpcore, idna, kiwisolver, Pygments, python-dateutil, SciPy and Starlette.
- Matplotlib uses the Matplotlib licence based on the PSF licence. Pillow uses MIT-CMU. Packaging is Apache-2.0 or BSD-2-Clause. Certifi uses MPL-2.0. Typing-extensions uses PSF-2.0. The tzdata distribution uses Apache-2.0.
- The installed package metadata and bundled licence notices cover platform-specific libraries. No package binaries are redistributed here.

## Development tools

OpenAI ChatGPT / Codex assisted with code, SVG illustration, tests, documentation,
local data analysis and debugging. CatBoost training and inference execute in
local Python processes. The application does not call an AI service. Browser
checks used Node.js (MIT) and Playwright (Apache-2.0) with Chrome. The optional
uv installer is MIT or Apache-2.0. These tools are not packaged with the source.

The external challenge dataset remains subject to its organisers' conditions.
