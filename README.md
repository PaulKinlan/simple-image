Note: This is a fork of the SimpleImage repository. It adds in extra functionality such as a file input toolbar to add images (rather than just drag and drop), previews local files using blob URLs in the editor for memory efficiency, and persists local images as self-contained `data:` URLs on save so saved blocks reload across sessions and work with HTML converters such as `editorjs-html`.

# Simple Image Tool

Provides Image Blocks for the [Editor.js](https://editorjs.io).

Works only with pasted image URLs and requires no server-side uploader.

![](assets/image-uploading.gif)

## Installation

### Install via NPM

Get the package

```shell
npm i --save-dev simple-image-editorjs
```

Include module at your application

```javascript
const SimpleImage = require('simple-image-editorjs');
```

### Download to your project's source dir

1. Upload folder `dist` from repository
2. Add `dist/bundle.js` file to your page.

### Load from CDN

You can load specific version of package from [jsDelivr CDN](https://www.jsdelivr.com/package/npm/simple-image-editorjs).

`https://cdn.jsdelivr.net/npm/simple-image-editorjs@latest`

Then require this script on page with Editor.js.

```html
<script src="..."></script>
```

## Usage

Add a new Tool to the `tools` property of the Editor.js initial config.

```javascript
var editor = EditorJS({
  ...
  
  tools: {
    ...
    image: SimpleImage,
  }
  
  ...
});
```

## Config Params

This Tool has no config params

## Tool's settings

![](https://capella.pics/c74cdeec-3405-48ac-a960-f784188cf9b4.jpg)

1. Add border

2. Stretch to full-width

3. Add background

## Output data

| Field          | Type      | Description                     |
| -------------- | --------- | ------------------------------- |
| url            | `string`  | image's url                     |
| caption        | `string`  | image's caption                 |
| withBorder     | `boolean` | add border to image             |
| withBackground | `boolean` | need to add background          |
| stretched      | `boolean` | stretch image to screen's width |


```json
{
    "type" : "image",
    "data" : {
        "url" : "https://www.tesla.com/tesla_theme/assets/img/_vehicle_redesign/roadster_and_semi/roadster/hero.jpg",
        "caption" : "Roadster // tesla.com",
        "withBorder" : false,
        "withBackground" : false,
        "stretched" : true
    }
}
```

## Rendering saved blocks with `editorjs-html`

Local files selected or dropped into the editor are encoded as `data:` URLs when saved, while pasted image URLs are saved as-is. Configure `editorjs-html` using the same block key you registered in `EditorJS({ tools: { ... } })` (for example `image`):

```javascript
const edjsParser = editorJsHtml({
  image: (block) => {
    const { url, caption } = block.data;
    return `<figure><img src="${url}" alt="${caption || ''}" />${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
  }
});
```
