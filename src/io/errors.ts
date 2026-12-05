const messages = {
  INVALID_PATH: 'Use a local file path without traversal, URL, network, device, or alternate-stream syntax.',
  INVALID_ROOT: 'An allowed root is not an accessible local directory.',
  PATH_NOT_ALLOWED: 'The file resolves outside the configured read roots.',
  NOT_REGULAR_FILE: 'Only regular files can be read.',
  FILE_TOO_LARGE: 'The input exceeds the 10 MiB file limit.',
  FILE_UNAVAILABLE: 'The file is missing, inaccessible, or changed while being opened.',
  INVALID_EXPORT_NAME: 'Use a simple JSON or HTML filename without paths or reserved names.',
  EXPORT_EXISTS: 'An export with this name already exists. Choose a new name.',
  EXPORT_FAILED: 'The export directory could not be accessed or the export could not be created.',
  UNSUPPORTED_FORMAT: 'Supported inputs are PDF, DOCX, and UTF-8 TXT files.',
  INVALID_TEXT_ENCODING: 'The text file must contain valid UTF-8 text without binary control characters.',
  TEXT_TOO_LARGE: 'The document exceeds the 200,000 extracted-character limit.',
  DOCUMENT_MALFORMED: 'The document is malformed or could not be safely read.',
  DOCUMENT_ENCRYPTED: 'Encrypted or password-protected documents are not supported.',
  PDF_PAGE_LIMIT: 'The PDF exceeds the 30-page limit.',
  DOCX_ENTRY_LIMIT: 'The DOCX archive exceeds the 500-entry limit.',
  DOCX_EXPANSION_LIMIT: 'The DOCX archive exceeds the 32 MiB actual expanded-data limit.',
  PARSER_BUSY: 'A document is already being parsed. Retry after it finishes.',
  PARSE_TIMEOUT: 'Document parsing exceeded the 20-second time limit.',
  PARSE_FAILED: 'The isolated document parser stopped before completing safely.',
} as const;

export type IoErrorCode = keyof typeof messages;
export class DocumentIoError extends Error {
  constructor(public readonly code: IoErrorCode) { super(messages[code]); this.name = 'DocumentIoError'; }
}
export function safeIoError(error: unknown, fallback: IoErrorCode): DocumentIoError {
  return error instanceof DocumentIoError ? error : new DocumentIoError(fallback);
}
export function isIoErrorCode(code: unknown): code is IoErrorCode {
  return typeof code === 'string' && Object.hasOwn(messages, code);
}
