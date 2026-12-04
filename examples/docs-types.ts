export interface DocApiRow {
  name: string;
  type: string;
  description: string;
}

export interface DocCodeTab {
  label: string;
  language: string;
  content: string;
}

export interface DocSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  code?: {
    label: string;
    language: string;
    content: string;
  };
  codeTabs?: DocCodeTab[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  apiRows?: DocApiRow[];
  mountThemeBuilder?: boolean;
}

export interface DocPage {
  id: string;
  title: string;
  category: string;
  parentTitle?: string;
  summary: string;
  keywords: string[];
  sections: DocSection[];
}
