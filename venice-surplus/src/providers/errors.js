// Messages must be safe to show to buyers: never include upstream bodies, URLs or credentials.
export class ProviderError extends Error {
  // retryable: another offer may succeed. text: billable output delivered before the failure.
  constructor(message, { retryable = false, status = 502, text = '' } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = retryable;
    this.status = status;
    this.text = text;
  }
}
