const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

// Ignore CSS import when loading source module directly in Node tests
require.extensions['.css'] = () => ({});
const SimpleImage = require('../src/index.js');

function createMockApi(overrides = {}) {
  const stretchedCalls = [];
  const notifications = [];
  return {
    stretchedCalls,
    notifications,
    api: {
      blocks: {
        getCurrentBlockIndex: () => 0,
        stretchBlock: (index, state) => stretchedCalls.push({ index, state }),
      },
      styles: {
        block: 'cdx-block',
        loader: 'cdx-loader',
        input: 'cdx-input',
        settingsButton: 'cdx-settings-button',
        settingsButtonActive: 'cdx-settings-button--active',
      },
      notifier: {
        show: (payload) => notifications.push(payload),
      },
      ...overrides,
    },
  };
}

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost:3000/',
  });

  const globals = [
    'window',
    'document',
    'HTMLElement',
    'Element',
    'Node',
    'FileReader',
    'Event',
  ];
  const previous = {};
  for (const key of globals) {
    previous[key] = global[key];
    global[key] = dom.window[key];
  }

  return {
    dom,
    cleanup() {
      for (const key of globals) {
        if (previous[key] === undefined) {
          delete global[key];
        } else {
          global[key] = previous[key];
        }
      }
      dom.window.close();
    },
  };
}

describe('SimpleImage', () => {
  let domEnv;

  beforeEach(() => {
    domEnv = setupDom();
  });

  afterEach(() => {
    domEnv.cleanup();
  });

  it('persists local files selected via file input as data URLs instead of blob URLs (issues #18, #19)', async () => {
    const originalCreateObjectURL = global.URL.createObjectURL;
    const originalRevokeObjectURL = global.URL.revokeObjectURL;
    const revokedUrls = [];
    global.URL.createObjectURL = () => 'blob:http://localhost:3000/test-preview-uuid';
    global.URL.revokeObjectURL = (url) => revokedUrls.push(url);

    try {
      const { api } = createMockApi();
      const tool = new SimpleImage({ data: {}, api });
      const wrapper = tool.render();

      const fileInput = wrapper.querySelector('input[type="file"]');
      assert.ok(fileInput, 'file input should be rendered when no URL is given');

      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const file = new domEnv.dom.window.File([pngBytes], 'photo.png', {
        type: 'image/png',
      });

      Object.defineProperty(fileInput, 'files', {
        value: [file],
        configurable: true,
      });
      fileInput.dispatchEvent(new domEnv.dom.window.Event('change'));

      // File input should be removed immediately and live preview may use blob URL
      assert.equal(wrapper.querySelector('input[type="file"]'), null);
      assert.equal(tool.nodes.image.src, 'blob:http://localhost:3000/test-preview-uuid');

      // Trigger image onload as browser would
      tool.nodes.image.onload();

      // save() awaits in-flight FileReader and returns persistent data: URL (never blob:)
      const saved = await tool.save(wrapper);
      assert.ok(saved.url.startsWith('data:image/png;base64,'), `Expected data URL, got ${saved.url}`);
      assert.equal(saved.caption, 'photo.png');

      // Synchronous save once file read completed also returns persistent data: URL
      const savedSync = tool.save(wrapper);
      assert.ok(savedSync.url.startsWith('data:image/png;base64,'));

      // editorjs-html compatibility: custom parser receives a portable data URL
      const html = `<img src="${saved.url}" alt="${saved.caption}" />`;
      assert.ok(html.includes('data:image/png;base64,'));
      assert.ok(!html.includes('blob:'));

      // Reloading saved data into a fresh SimpleImage block works cleanly (#19)
      const reloaded = new SimpleImage({ data: saved, api });
      const reloadedWrapper = reloaded.render();
      assert.equal(reloaded.nodes.image.src, saved.url);
      reloaded.nodes.image.onload();
      assert.ok(reloadedWrapper.querySelector('img'));

      // Removing block cleans up temporary blob preview URL
      tool.removed();
      assert.deepEqual(revokedUrls, ['blob:http://localhost:3000/test-preview-uuid']);
    } finally {
      global.URL.createObjectURL = originalCreateObjectURL;
      global.URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('handles canceled file selection without throwing', () => {
    const { api } = createMockApi();
    const tool = new SimpleImage({ data: {}, api });
    const wrapper = tool.render();
    const fileInput = wrapper.querySelector('input[type="file"]');

    Object.defineProperty(fileInput, 'files', {
      value: [],
      configurable: true,
    });
    assert.doesNotThrow(() => {
      fileInput.dispatchEvent(new domEnv.dom.window.Event('change'));
    });
    assert.ok(wrapper.querySelector('input[type="file"]'));
  });

  it('handles pasted files even when loadButton is already removed and saves data URLs', async () => {
    const { api } = createMockApi();
    const tool = new SimpleImage({ data: { url: 'https://example.com/initial.png' }, api });
    const wrapper = tool.render();
    tool.nodes.image.onload();

    const file = new domEnv.dom.window.File(['hello'], 'pasted.png', {
      type: 'image/png',
    });

    assert.doesNotThrow(() => {
      tool.onPaste({ type: 'file', detail: { file } });
    });

    const saved = await tool.save(wrapper);
    assert.ok(saved.url.startsWith('data:image/png;base64,'));
    assert.equal(saved.caption, 'pasted.png');
    tool.removed();
  });

  it('loads the built UMD dist/bundle.js cleanly', () => {
    const BuiltSimpleImage = require('../dist/bundle.js');
    assert.equal(typeof BuiltSimpleImage, 'function');
    assert.equal(BuiltSimpleImage.toolbox.title, 'Image');
    const { api } = createMockApi();
    const instance = new BuiltSimpleImage({
      data: { url: 'data:image/png;base64,AAAA', caption: 'built' },
      api,
    });
    const el = instance.render();
    assert.ok(el.classList.contains('cdx-simple-image'));
  });

  it('removes loading spinner and shows error state when saved image fails to load (issue #19)', () => {
    const { api, notifications } = createMockApi();
    const tool = new SimpleImage({
      data: { url: 'blob:http://localhost:3000/dead-blob-id' },
      api,
    });
    const wrapper = tool.render();

    assert.ok(wrapper.querySelector('.cdx-loader'), 'loader should appear initially');

    tool.nodes.image.onerror(new domEnv.dom.window.Event('error'));

    assert.equal(wrapper.querySelector('.cdx-loader'), null, 'loader must be removed on error');
    assert.ok(wrapper.querySelector('.cdx-simple-image__error'), 'error message should be shown');
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].style, 'error');
  });

  it('preserves URL and tunes for pasted remote images', () => {
    const { api, stretchedCalls } = createMockApi();
    const tool = new SimpleImage({ data: {}, api });
    const wrapper = tool.render();

    tool.onPaste({
      type: 'pattern',
      detail: { data: 'https://example.com/roadster.webp?size=large' },
    });
    tool.nodes.image.onload();

    const settings = tool.renderSettings();
    const buttons = settings.querySelectorAll('.cdx-settings-button');
    assert.equal(buttons.length, 3);
    buttons[0].click(); // withBorder
    buttons[1].click(); // stretched

    const saved = tool.save(wrapper);
    assert.equal(saved.url, 'https://example.com/roadster.webp?size=large');
    assert.equal(saved.withBorder, true);
    assert.equal(saved.stretched, true);
    assert.equal(saved.withBackground, false);
    assert.ok(stretchedCalls.some((c) => c.state === true));
  });

  it('matches modern image URLs in pasteConfig and exposes expected sanitize rules', () => {
    const regex = SimpleImage.pasteConfig.patterns.image;
    assert.equal(regex.test('https://example.com/photo.jpg'), true);
    assert.equal(regex.test('https://example.com/photo.webp?w=800'), true);
    assert.equal(regex.test('https://example.com/photo.avif'), true);
    assert.equal(regex.test('https://example.com/page.html'), false);
    assert.deepEqual(SimpleImage.sanitize, {
      url: {},
      withBorder: {},
      withBackground: {},
      stretched: {},
      caption: { br: true },
    });
  });
});
