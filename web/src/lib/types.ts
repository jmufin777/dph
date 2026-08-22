export type PeriodStatus = "open" | "closed";

export type DocumentSource = "upload" | "camera" | "idoklad";

export type DocumentKind = "received" | "issued" | "receipt" | "credit" | "other";

export type Period = {
  id: string;
  workspace_id?: string;
  year: number;
  month: number;
  status: PeriodStatus;
  notes: string | null;
  created_at: string;
  docs?: number;
};

export type DocumentRecord = {
  id: string;
  workspace_id?: string;
  period_id: string | null;
  source: DocumentSource;
  kind: DocumentKind;
  file_name: string | null;
  mime_type: string | null;
  content_hash?: string | null;
  file_size?: string | number | null;
  file_mtime?: string | null;
  storage_path: string;
  thumbnail_path: string | null;
  page_count: number;
  width_px: number | null;
  height_px: number | null;
  duzp: string | null;
  issue_date: string | null;
  doc_number: string | null;
  counterparty_name: string | null;
  ico: string | null;
  dic: string | null;
  currency: string;
  amount_net: string | null;
  amount_vat: string | null;
  amount_gross: string | null;
  vat_rate: string | null;
  ocr_text: string | null;
  analysis: DocumentAnalysis | null;
  idoklad_id: string | null;
  idoklad_type: string | null;
  created_at: string;
  updated_at: string;
};

export type DocumentPage = {
  id: string;
  document_id: string;
  page_index: number;
  storage_path: string;
  mime_type: string | null;
  width_px: number | null;
  height_px: number | null;
};

export type DocumentAnalysis = {
  engine?: string;
  confidence?: number;
  vat_breakdown?: VatLine[];
  notes?: string;
  facts?: number;
};

export type VatLine = {
  rate: number;
  net: number;
  vat: number;
  gross: number;
};

export type LayoutItemKind = "image" | "text" | "invoice-list";

export type LayoutCrop = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type LayoutItem = {
  id: string;
  kind?: LayoutItemKind;
  documentId?: string;
  pageId?: string;
  text?: string;
  crop?: LayoutCrop;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type LayoutPage = {
  items: LayoutItem[];
  role?: "docs" | "invoices";
};

export type PeriodLayout = {
  id: string;
  period_id: string;
  name: string;
  page_width: number;
  page_height: number;
  pages: LayoutPage[];
  updated_at: string;
};

export type AppSettings = {
  issuer_ico: string;
  idoklad_client_id: string;
  idoklad_client_secret: string;
  openai_api_key: string;
  openai_base_url: string;
  openai_model: string;
};

export const A4_WIDTH = 595;
export const A4_HEIGHT = 842;
export const PAGE_MARGIN = 22;
export const PAGE_GAP = 10;
