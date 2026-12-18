/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PAYROLL_SOURCE?: 'snapshot' | 'http';
  readonly VITE_PAYROLL_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
