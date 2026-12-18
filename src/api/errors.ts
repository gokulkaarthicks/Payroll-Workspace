export class PayrollApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = 'payroll_error') {
    super(message);
    this.name = 'PayrollApiError';
    this.status = status;
    this.code = code;
  }
}
