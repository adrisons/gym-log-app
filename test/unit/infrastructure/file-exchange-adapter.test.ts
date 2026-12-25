import { describe, expect, it, vi, afterEach } from 'vitest';
import { FileTooLargeError } from '@/application/errors';
import { FileExchangeAdapter } from '../../../src/infrastructure/file-exchange-adapter';

// jsdom has neither showSaveFilePicker nor showOpenFilePicker (same
// "no real browser API in a unit test" boundary the storage adapters'
// own contract suite documents), so this suite exercises the
// <a download>/<input type="file"> fallback path — also the realistic
// path for any browser lacking the File System Access API (Firefox,
// older WebKit), per contracts/file-exchange-port.md.

describe('FileExchangeAdapter (spec 006 contracts/file-exchange-port.md)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('saveFile fallback (<a download>)', () => {
    it('creates an object URL, clicks a download anchor, and revokes the URL', async () => {
      const createObjectURL = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:fake-url');
      const revokeObjectURL = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);

      const adapter = new FileExchangeAdapter();
      await adapter.saveFile('export.json', '{"a":1}', 'application/json');

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
    });
  });

  describe('pickFile fallback (<input type="file">)', () => {
    it('resolves the file name and text content once a file is selected', async () => {
      const adapter = new FileExchangeAdapter();
      const clickSpy = vi
        .spyOn(HTMLInputElement.prototype, 'click')
        .mockImplementation(function (this: HTMLInputElement) {
          const file = new File(['{"hello":true}'], 'picked.json', {
            type: 'application/json',
          });
          Object.defineProperty(this, 'files', {
            value: [file],
            configurable: true,
          });
          this.dispatchEvent(new Event('change'));
        });

      const result = await adapter.pickFile('application/json', 1024);

      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        name: 'picked.json',
        content: '{"hello":true}',
      });
    });

    it('refuses a file over the limit without reading it (spec 011 FR-008)', async () => {
      const file = new File(['12345'], 'big.json');
      const read = vi.spyOn(file, 'text');
      vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(
        function (this: HTMLInputElement) {
          Object.defineProperty(this, 'files', { value: [file] });
          this.dispatchEvent(new Event('change'));
        },
      );

      await expect(
        new FileExchangeAdapter().pickFile('application/json', 4),
      ).rejects.toThrow(FileTooLargeError);
      expect(read).not.toHaveBeenCalled();
    });

    it('resolves undefined when the dialog is dismissed with no selection', async () => {
      vi.useFakeTimers();
      const adapter = new FileExchangeAdapter();
      vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {
        // Simulate the OS dialog closing with nothing chosen: focus
        // returns to the window with no 'change' event.
        window.dispatchEvent(new Event('focus'));
      });

      const pending = adapter.pickFile('application/json', 1024);
      await vi.advanceTimersByTimeAsync(400);
      await expect(pending).resolves.toBeUndefined();
      vi.useRealTimers();
    });
  });
});
