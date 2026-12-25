/**
 * A problem the assistant can explain to the user. Messages are fixed text: the API key
 * travels in the URL, so nothing from the request or the raw error may appear in them.
 */
export class EiaError extends Error {
  override readonly name = 'EiaError';
}
