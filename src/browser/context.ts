import type { JsonValue, ProducerEventInput } from '../core/index.js';

function mergeObject(
  defaults: Record<string, JsonValue>,
  value: unknown,
): Record<string, JsonValue> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return defaults;
  }

  return { ...defaults, ...value } as Record<string, JsonValue>;
}

/** Adds the objects `page` and `context`. URLs are sent in full, including query and hash. */
export function withBrowserContext(input: ProducerEventInput): ProducerEventInput {
  const page: Record<string, JsonValue> = {};
  const context: Record<string, JsonValue> = {};

  if (typeof location !== 'undefined') {
    page.path = location.pathname;
    page.url = location.href;
  }

  if (typeof document !== 'undefined') {
    if (document.referrer) page.referrer = document.referrer;
    if (document.title) page.title = document.title;
  }

  if (typeof navigator !== 'undefined' && navigator.language) {
    context.locale = navigator.language;
  }

  try {
    context.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // Some constrained runtimes do not expose timezone data.
  }

  if (typeof window !== 'undefined') {
    context.viewport = {
      height: window.innerHeight,
      width: window.innerWidth,
    };

    if (window.screen) {
      context.screen = {
        height: window.screen.height,
        width: window.screen.width,
      };
    }
  }

  return {
    ...input,
    context: mergeObject(context, input.context),
    page: mergeObject(page, input.page),
  };
}

/**
 * Adds the flat page fields of Google's common event data, which many server-side GTM tags read:
 * https://developers.google.com/tag-platform/tag-manager/server-side/common-event-data
 */
export function withCommonEventData(input: ProducerEventInput): ProducerEventInput {
  const data: Record<string, JsonValue> = {};

  if (typeof location !== 'undefined') {
    data.page_location = location.href;
    data.page_path = location.pathname;
    data.page_hostname = location.hostname;
  }

  if (typeof document !== 'undefined') {
    if (document.referrer) data.page_referrer = document.referrer;
    if (document.title) data.page_title = document.title;
    if (document.characterSet) data.page_encoding = document.characterSet;
  }

  if (typeof navigator !== 'undefined' && navigator.language) data.language = navigator.language;

  if (typeof window !== 'undefined') {
    if (window.screen) data.screen_resolution = `${window.screen.width}x${window.screen.height}`;
    if (window.innerWidth && window.innerHeight) data.viewport_size = `${window.innerWidth}x${window.innerHeight}`;
  }

  return { ...data, ...input };
}
