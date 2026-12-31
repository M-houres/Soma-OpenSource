export interface InitialCreditCatalogItem {
  code: string;
  name: string;
  description: string;
  priceCents: number;
  points: number;
  sortOrder: number;
  isActive: true;
  metadata: {
    catalogVersion: string;
    source: string;
    paidSalesEnabled: false;
  };
}

export const INITIAL_CREDIT_CATALOG = [
  {
    code: "SOMA_CREDITS_29000",
    name: "体验包",
    description: "29,000 点，适合首次体验与轻量研究任务",
    priceCents: 2900,
    points: 29000,
    sortOrder: 10,
    isActive: true,
    metadata: {
      catalogVersion: "2026-12-07-four-tier",
      source: "initial-catalog",
      paidSalesEnabled: false
    }
  },
  {
    code: "SOMA_CREDITS_120000",
    name: "标准包",
    description: "120,000 点，适合日常科研与多项目使用",
    priceCents: 9900,
    points: 120000,
    sortOrder: 20,
    isActive: true,
    metadata: {
      catalogVersion: "2026-12-07-four-tier",
      source: "initial-catalog",
      paidSalesEnabled: false
    }
  },
  {
    code: "SOMA_CREDITS_260000",
    name: "专业包",
    description: "260,000 点，适合高频研究与长上下文任务",
    priceCents: 19900,
    points: 260000,
    sortOrder: 30,
    isActive: true,
    metadata: {
      catalogVersion: "2026-12-07-four-tier",
      source: "initial-catalog",
      paidSalesEnabled: false
    }
  },
  {
    code: "SOMA_CREDITS_560000",
    name: "旗舰包",
    description: "560,000 点，适合高强度项目与团队协作",
    priceCents: 39900,
    points: 560000,
    sortOrder: 40,
    isActive: true,
    metadata: {
      catalogVersion: "2026-12-07-four-tier",
      source: "initial-catalog",
      paidSalesEnabled: false
    }
  }
] as const satisfies readonly InitialCreditCatalogItem[];
