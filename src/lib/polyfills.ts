/**
 * Small polyfills for browsers Grove supports that lack a feature its libraries use.
 *
 * Async iteration of a ReadableStream (`for await (const chunk of stream)`): pdf.js 5 reads a page's text this way in
 * `getTextContent`, which the paper text view needs. Safari (26.2 at the time of writing) does not support it, so the
 * call failed and the text view stayed empty while the printed page (which reads text another way) worked.
 */
type Reader = ReadableStreamDefaultReader<unknown>;
const proto = typeof ReadableStream === 'undefined' ? null : (ReadableStream.prototype as unknown as Record<PropertyKey, unknown>);
if (proto && typeof proto[Symbol.asyncIterator] !== 'function') {
  const values = function (this: ReadableStream<unknown>, options?: { preventCancel?: boolean }) {
    const reader: Reader = this.getReader();
    const preventCancel = !!options?.preventCancel;
    return {
      async next() {
        try {
          const result = await reader.read();
          if (result.done) reader.releaseLock();
          return result;
        } catch (e) {
          reader.releaseLock();
          throw e;
        }
      },
      async return(value?: unknown) {
        if (!preventCancel) {
          const cancelled = reader.cancel(value);
          reader.releaseLock();
          await cancelled;
        } else {
          reader.releaseLock();
        }
        return { done: true as const, value };
      },
      [Symbol.asyncIterator]() { return this; },
    };
  };
  const define = (key: PropertyKey) => Object.defineProperty(proto, key, { value: values, writable: true, configurable: true });
  if (typeof proto.values !== 'function') define('values');
  define(Symbol.asyncIterator);
}

export {};
