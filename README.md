# [Eagle] RAW EXIF Metadata

[![Version](https://img.shields.io/badge/last%20release-v2.3.1-blue)](https://github.com/tuki0918/eagle-raw-exif-inspector/releases/tag/v2.3.1)
[![Version](https://img.shields.io/badge/dynamic/json?url=https://community-en.eagle.cool/api/plugin/1152a2b2-499f-4d4e-afd2-2554fe44808a?locale=en&query=$.data.lasteVersion.version&label=store&prefix=v&color=blue)](https://community-en.eagle.cool/plugin/1152a2b2-499f-4d4e-afd2-2554fe44808a)
[![Downloads](https://img.shields.io/badge/dynamic/json?url=https://community-en.eagle.cool/api/plugin/1152a2b2-499f-4d4e-afd2-2554fe44808a?locale=en&query=$.data.downloads&label=downloads&color=blue)](https://community-en.eagle.cool/plugin/1152a2b2-499f-4d4e-afd2-2554fe44808a)


![](docs/sample1.png)

[Eagle](https://eagle.sjv.io/RGANON)

## Features

A quick EXIF viewer plugin for PNG, JPEG, and WebP images.

- **Favorites** — Pin frequently used metadata fields for quick access
- **Field visibility** — Show only the metadata you need
- **One-click copy** — Copy metadata values instantly
- **JSON formatting** — Make structured metadata easier to read

| Light | Dark |
| --- | --- |
| <img src="docs/metadata-fields-demo-light.jpg" alt="Metadata field list in the light theme"> | <img src="docs/metadata-fields-demo-dark.jpg" alt="Metadata field list in the dark theme"> |

### Settings

Preferences are saved locally.

| Setting | Default | Description |
| --- | --- | --- |
| Format JSON automatically | On | Pretty-print structured metadata such as ComfyUI and NovelAI data. Nested hierarchy expansion remains manual. |
| Collapse long values | On | Show a compact preview of long values and expand them with **Show more**. |
| Show favorites first | On | Display favorited fields before other visible fields. |
| Show full paths for nested fields | Off | Display technical paths such as `parameters.seed`. |
| Include field name when copying | Off | Copy `Model: XYZ` instead of only `XYZ`. |
| Show NovelAI prompt at the top | Off | Show NovelAI base and character captions at the top, with a base/negative switch and copy buttons. |

<details>
<summary>Also supports images from:</summary>

- `ComfyUI Workflows`
- `Stable Diffusion`
- `NovelAI`
- `Midjourney`
- `Nijijourney`

</details>

## Batch tags from metadata fields

Open the plugin from Eagle's plugin panel to get a separate window. It reads the metadata of many images at once. For each field name you list, it adds a `Name:Value` tag.

![](docs/panel.png)

### Write field names

The list starts as two lines, `Software` and `Source`. Your edits are saved. If you clear the list, it stays empty. **Reset to default** brings back the two lines.

| Rule | Example |
| --- | --- |
| Write one field per line. A comma is part of the name, so it does not split the line. | `a,b` is one field named `a,b`. |
| Matching is case-sensitive. | `Seed` does not match `seed`. |
| A name matches only the field at that exact path, as the inspector shows it. Turn on **Show full paths for nested fields** to see the paths. | `seed` matches only the top-level `seed`, not `parameters.seed`. |
| Start a name with `*.` to match it at any depth. The tag name leaves out `*.`. | `*.seed` matches `seed`, `parameters.seed` and `Comment[0].seed`, and adds `seed:Value` tags. |
| Array elements match only by their path, not by the index alone. | `Comment[0]` |
| A key whose name contains dots matches like a path. | `a.b` matches both a key named `a.b` and `b` inside `a`. |
| Values over 100 characters, after spaces are collapsed, are not tagged. The result shows under each field how many were skipped. | A long prompt is skipped. |

A field that holds a list of plain values adds one tag per value. Fields that contain nested objects add no tag; write the path of a value inside them instead. `0` and `false` are kept. Blank values are skipped.

## Installation

Eagle Community: [Plugin page](https://community-en.eagle.cool/plugin/1152a2b2-499f-4d4e-afd2-2554fe44808a)

or, Manual Installation: [GitHub Releases page](https://github.com/tuki0918/eagle-raw-exif-inspector/releases)

## Usage

```sh
npm ci
npm run build
```

- Import the `dist` folder as a plugin in Eagle App.

## Contributing

Contributions are welcome! Feel free to open issues or submit pull requests to improve the plugin.
