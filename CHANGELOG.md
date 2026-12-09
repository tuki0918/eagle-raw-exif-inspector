## [2.3.1] - 2026-12-09
### Changed
- Batch window field names now match only the field at that exact path. Start a name with `*.` to match it at any depth (for example, `*.seed`); the tag name leaves out `*.`

## [2.3.0] - 2026-12-08
### Added
- Added a batch window that adds `Field:Value` tags to the selected items or the whole library, using any metadata field names you enter
- Added an option to show the NovelAI prompt and character captions at the top, with a base/negative switch and copy buttons
### Fixed
- Fixed NovelAI metadata reading hanging forever when image decoding fails

## [2.2.0] - 2025-11-18
### Added
- Added JSON expansion feature to recursively display JSON objects as nested fields
- Added three-state format toggle (off → formatted → expanded → off)

## [2.1.0] - 2025-10-19
### Added
- Added WebP format support

## [2.0.0] - 2025-08-08
### Added
- Added Favorites feature to bookmark important EXIF fields for quick access
- Added Show/Hide Fields functionality to control which EXIF data to display
- Added JSON Formatting to convert EXIF data to clean, readable JSON format

## [1.2.0] - 2025-07-07
### Added
- Added NovelAI stealth metadata extraction support (LSB steganography)

## [1.1.0] - 2025-06-08
### Added
- Added a popup menu to copy selected text
### Fixed
- Fixed the display of binary data

## [1.0.0] - 2025-05-24
### Added
- Initial preview release
